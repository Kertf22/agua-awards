# ESP32 · teste local de OLED e Wi-Fi

Projeto independente do site e do bot. O ESP-WROOM-32 exibe apenas o estado da conexão Wi-Fi e o IP local no OLED SSD1306 128×64.

Com a placa desligada, conecte GND → GND, VCC → 3V3, SDA → GPIO 21 e SCL → GPIO 22. [Diagrama](ligacoes-esp32-oled.png).

Em `firmware/`, use `pio run` para compilar e `pio device list` para conferir a porta. Com apenas a placa desejada conectada, `pio run -t upload` substitui o programa atual.

Para trocar de rede, segure BOOT por 3 segundos com a placa já ligada. Entre em `Agua-Awards` com a senha temporária exibida no OLED e abra `http://192.168.4.1`. Selecione **Configure WiFi**, escolha uma rede de 2,4 GHz e salve.
