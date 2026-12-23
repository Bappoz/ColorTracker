// Ponte entre a página de demonstração e o pipeline do robô.
//
// Só números cruzam a fronteira: a página escreve um quadro RGBA em
// `ecv_frame()`, chama `ecv_process()` e lê o resultado campo a campo. Toda a
// memória é estática, como no firmware — aqui também não existe malloc.
#include "ecv_web.hpp"

#include "ecv/app/sumo_vision.hpp"
#include "ecv/vision/calibrate.hpp"
#include "ecv/vision/color.hpp"

namespace {

using namespace ecv;

constexpr int kW = ECV_WEB_WIDTH;
constexpr int kH = ECV_WEB_HEIGHT;
constexpr int kPixels = kW * kH;
/// Lado do recorte usado para medir a cor em volta do ponto tocado.
constexpr int16_t kPickSide = 18;

uint8_t g_rgba[kPixels * 4];
uint8_t g_rgb[kPixels * 3];
uint8_t g_mask_rgba[kPixels * 4];
SumoStorage<kW, kH> g_storage;
CalibrationWorkspace g_calibration;
SumoResult g_result;

SumoConfig make_config(const HsvRange& target, bool dynamic_roi, uint32_t min_area) {
    SumoConfig cfg;
    cfg.frame_w = kW;
    cfg.frame_h = kH;
    cfg.target = target;
    cfg.min_area = min_area;
    // Folga do tamanho do quadro = a ROI é sempre o quadro inteiro. Serve para a
    // página mostrar o que a ROI dinâmica economiza.
    if (!dynamic_roi) cfg.roi_padding = kW;
    cfg.pd.kp = 0.8f;
    cfg.pd.kd = 0.05f;
    return cfg;
}

/// Vermelho vivo, que dá a volta no zero do matiz.
constexpr HsvRange kDefaultTarget{172, 8, 120, 255, 80, 255};

SumoVision& vision() {
    static SumoVision instance(make_config(kDefaultTarget, true, 60), g_storage.view());
    return instance;
}

ImageView load_frame() {
    for (int i = 0; i < kPixels; ++i) {
        g_rgb[i * 3] = g_rgba[i * 4];
        g_rgb[i * 3 + 1] = g_rgba[i * 4 + 1];
        g_rgb[i * 3 + 2] = g_rgba[i * 4 + 2];
    }
    return ImageView{g_rgb, kW, kH, kW * 3, PixelFormat::kRgb888};
}

/// A máscara do pipeline é local à ROI; a página quer vê-la no lugar certo.
void paint_mask(const Rect& roi) {
    for (int i = 0; i < kPixels; ++i) {
        g_mask_rgba[i * 4] = g_mask_rgba[i * 4 + 1] = g_mask_rgba[i * 4 + 2] = 255;
        g_mask_rgba[i * 4 + 3] = 0;
    }
    for (int y = 0; y < roi.h; ++y) {
        for (int x = 0; x < roi.w; ++x) {
            g_mask_rgba[((y + roi.y) * kW + x + roi.x) * 4 + 3] = g_storage.mask[y * kW + x];
        }
    }
}

}  // namespace

uint8_t* ecv_frame() {
    return g_rgba;
}

const uint8_t* ecv_mask() {
    return g_mask_rgba;
}

void ecv_process(float dt) {
    // Aba em segundo plano entrega um intervalo de minutos; o filtro não foi
    // feito para prever tão longe.
    if (!(dt > 0.0f)) dt = 0.0f;
    if (dt > 0.25f) dt = 0.25f;
    g_result = vision().process(load_frame(), dt);
    paint_mask(g_result.roi);
}

int32_t ecv_pick(int32_t x, int32_t y) {
    if (x < 0 || y < 0 || x >= kW || y >= kH) return 0;
    const Rect around{static_cast<int16_t>(x - kPickSide / 2),
                      static_cast<int16_t>(y - kPickSide / 2), kPickSide, kPickSide};
    const CalibrationResult found = estimate_hsv_range(load_frame(), around, g_calibration);
    if (found.samples == 0 || found.low_chroma) return 0;
    vision().set_target_range(found.range);
    vision().reset();
    return 1;
}

void ecv_configure(int32_t dynamic_roi, int32_t min_area) {
    const uint32_t area = min_area < 1 ? 1u : static_cast<uint32_t>(min_area);
    const HsvRange target = vision().config().target;
    vision() = SumoVision(make_config(target, dynamic_roi != 0, area), g_storage.view());
}

void ecv_reset() {
    vision().set_target_range(kDefaultTarget);
    vision().reset();
}

float ecv_value(int32_t field) {
    const SumoResult& r = g_result;
    const HsvRange& target = vision().config().target;
    switch (static_cast<EcvField>(field)) {
        case ECV_STATE: return static_cast<float>(r.state);
        case ECV_TARGET_X: return r.target.x;
        case ECV_TARGET_Y: return r.target.y;
        case ECV_BOX_X: return r.box.x;
        case ECV_BOX_Y: return r.box.y;
        case ECV_BOX_W: return r.box.w;
        case ECV_BOX_H: return r.box.h;
        case ECV_ROI_X: return r.roi.x;
        case ECV_ROI_Y: return r.roi.y;
        case ECV_ROI_W: return r.roi.w;
        case ECV_ROI_H: return r.roi.h;
        case ECV_AREA: return static_cast<float>(r.area);
        case ECV_LEFT: return r.cmd.left;
        case ECV_RIGHT: return r.cmd.right;
        case ECV_HUE_MIN: return target.h_min;
        case ECV_HUE_MAX: return target.h_max;
        case ECV_SAT_MIN: return target.s_min;
        case ECV_VAL_MIN: return target.v_min;
    }
    return 0.0f;
}
