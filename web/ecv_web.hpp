// Funções que a página de demonstração chama. Compilam também no host, para
// que os testes passem pelo mesmo código que roda no navegador.
#pragma once

#include <cstdint>

#define ECV_WEB_WIDTH 320
#define ECV_WEB_HEIGHT 240

#if defined(__wasm__)
#define ECV_EXPORT(name) __attribute__((export_name(#name)))
#else
#define ECV_EXPORT(name)
#endif

/// Campos do último resultado. A ordem é repetida em `web/site/main.js`.
enum EcvField : int32_t {
    ECV_STATE = 0,  ///< 0 procurando, 1 rastreando, 2 prevendo
    ECV_TARGET_X,
    ECV_TARGET_Y,
    ECV_BOX_X,
    ECV_BOX_Y,
    ECV_BOX_W,
    ECV_BOX_H,
    ECV_ROI_X,
    ECV_ROI_Y,
    ECV_ROI_W,
    ECV_ROI_H,
    ECV_AREA,
    ECV_LEFT,
    ECV_RIGHT,
    ECV_HUE_MIN,
    ECV_HUE_MAX,
    ECV_SAT_MIN,
    ECV_VAL_MIN,
};

extern "C" {
/// Onde escrever o quadro: 320x240, R G B A.
ECV_EXPORT(ecv_frame) uint8_t* ecv_frame();
/// Máscara do último quadro, branca com alfa 0 ou 255, no mesmo formato.
ECV_EXPORT(ecv_mask) const uint8_t* ecv_mask();
/// Uma iteração do robô. `dt` em segundos desde o quadro anterior.
ECV_EXPORT(ecv_process) void ecv_process(float dt);
/// Calibra com a cor em volta do ponto. Devolve 0, sem mudar nada, quando ali
/// não há cor suficiente (cinza, preto, branco).
ECV_EXPORT(ecv_pick) int32_t ecv_pick(int32_t x, int32_t y);
/// Refaz o pipeline com outra configuração, mantendo a cor.
ECV_EXPORT(ecv_configure) void ecv_configure(int32_t dynamic_roi, int32_t min_area);
/// Volta à cor de fábrica.
ECV_EXPORT(ecv_reset) void ecv_reset();
/// Um campo de `EcvField`.
ECV_EXPORT(ecv_value) float ecv_value(int32_t field);
}
