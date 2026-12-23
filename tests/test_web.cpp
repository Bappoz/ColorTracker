// A ponte da página de demonstração, exercitada no host: mesmas funções, mesma
// memória estática, só sem o navegador.
#include "ecv_web.hpp"
#include "test_harness.hpp"

namespace {

constexpr int kW = ECV_WEB_WIDTH;
constexpr int kH = ECV_WEB_HEIGHT;

void fill(uint8_t r, uint8_t g, uint8_t b) {
    uint8_t* p = ecv_frame();
    for (int i = 0; i < kW * kH; ++i) {
        p[i * 4] = r;
        p[i * 4 + 1] = g;
        p[i * 4 + 2] = b;
        p[i * 4 + 3] = 255;
    }
}

void square(int cx, int cy, int side, uint8_t r, uint8_t g, uint8_t b) {
    uint8_t* p = ecv_frame();
    for (int y = cy - side / 2; y < cy + side / 2; ++y) {
        for (int x = cx - side / 2; x < cx + side / 2; ++x) {
            if (x < 0 || y < 0 || x >= kW || y >= kH) continue;
            uint8_t* px = p + (y * kW + x) * 4;
            px[0] = r;
            px[1] = g;
            px[2] = b;
        }
    }
}

int value(EcvField f) {
    return static_cast<int>(ecv_value(f));
}

void start() {
    ecv_configure(1, 60);
    ecv_reset();
    fill(40, 40, 42);
}

constexpr float kDt = 1.0f / 30.0f;

}  // namespace

ECV_TEST(web_rastreia_vermelho_de_fabrica_e_estreita_a_roi) {
    start();
    square(100, 120, 40, 210, 30, 30);
    ecv_process(kDt);
    CHECK_EQ(value(ECV_STATE), 1);
    CHECK_EQ(value(ECV_ROI_W), kW);  // primeiro quadro: varre tudo
    CHECK_NEAR(value(ECV_TARGET_X), 100, 1);
    CHECK_NEAR(value(ECV_TARGET_Y), 120, 1);
    ecv_process(kDt);
    CHECK(value(ECV_ROI_W) < 160);
    CHECK_EQ(value(ECV_STATE), 1);
    // Alvo à esquerda do centro: a roda direita empurra mais.
    CHECK(ecv_value(ECV_RIGHT) > ecv_value(ECV_LEFT));
}

ECV_TEST(web_mascara_sai_na_posicao_do_quadro_e_nao_da_roi) {
    start();
    square(250, 60, 30, 210, 30, 30);
    ecv_process(kDt);
    ecv_process(kDt);  // agora com a ROI longe da origem
    CHECK(value(ECV_ROI_X) > 100);
    const uint8_t* mask = ecv_mask();
    CHECK_EQ(static_cast<int>(mask[(60 * kW + 250) * 4 + 3]), 255);
    CHECK_EQ(static_cast<int>(mask[(5 * kW + 5) * 4 + 3]), 0);
    CHECK_EQ(static_cast<int>(mask[(200 * kW + 250) * 4 + 3]), 0);
}

ECV_TEST(web_tocar_numa_cor_troca_o_alvo) {
    start();
    square(80, 120, 40, 210, 30, 30);
    square(240, 120, 40, 30, 90, 220);
    ecv_process(kDt);
    CHECK_NEAR(value(ECV_TARGET_X), 80, 1);
    CHECK_EQ(ecv_pick(240, 120), 1);
    ecv_process(kDt);
    CHECK_NEAR(value(ECV_TARGET_X), 240, 1);
    // Trocar a configuração não esquece a cor escolhida.
    ecv_configure(0, 60);
    ecv_process(kDt);
    ecv_process(kDt);
    CHECK_NEAR(value(ECV_TARGET_X), 240, 1);
    CHECK_EQ(value(ECV_ROI_W), kW);  // ROI dinâmica desligada
}

ECV_TEST(web_tocar_em_cinza_ou_fora_nao_muda_nada) {
    start();
    square(80, 120, 40, 210, 30, 30);
    CHECK_EQ(ecv_pick(200, 60), 0);
    CHECK_EQ(ecv_pick(-1, 60), 0);
    CHECK_EQ(ecv_pick(kW, 0), 0);
    CHECK_EQ(ecv_pick(0, kH), 0);
    ecv_process(kDt);
    CHECK_NEAR(value(ECV_TARGET_X), 80, 1);
}

ECV_TEST(web_alvo_escondido_e_previsto_e_depois_procurado) {
    start();
    int x = 60;
    for (int i = 0; i < 20; ++i, x += 5) {
        fill(40, 40, 42);
        square(x, 120, 30, 210, 30, 30);
        ecv_process(kDt);
    }
    const int last = value(ECV_TARGET_X);
    fill(40, 40, 42);
    for (int i = 0; i < 6; ++i) ecv_process(kDt);
    CHECK_EQ(value(ECV_STATE), 2);
    CHECK(value(ECV_TARGET_X) > last + 15);  // seguiu na mesma direção
    for (int i = 0; i < 20; ++i) ecv_process(kDt);
    CHECK_EQ(value(ECV_STATE), 0);
}

ECV_TEST(web_intervalo_absurdo_nao_estraga_o_filtro) {
    start();
    for (float dt : {0.0f, -1.0f, 1e9f, kDt, kDt, kDt}) {
        fill(40, 40, 42);
        square(160, 120, 30, 210, 30, 30);
        ecv_process(dt);
    }
    CHECK_EQ(value(ECV_STATE), 1);
    CHECK_NEAR(value(ECV_TARGET_X), 160, 2);
    CHECK_EQ(value(static_cast<EcvField>(99)), 0);
}
