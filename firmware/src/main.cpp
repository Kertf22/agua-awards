#include <Arduino.h>
#include <Wire.h>
#include <WiFiManager.h>
#include <Adafruit_SSD1306.h>

namespace {
constexpr int oledSda = 21;
constexpr int oledScl = 22;
Adafruit_SSD1306 oled(128, 64, &Wire, -1, 100000, 100000);

constexpr int bootButton = 0;
constexpr char portalName[] = "Agua-Awards";
WiFiManager wifiManager;
char portalPassword[13] = {};
bool displayReady = false;

void showWifiStatus(const char* title, const String& detail, const String& hint) {
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(2);
  oled.setCursor(4, 0);
  oled.print("AGUA");
  oled.setTextSize(1);
  oled.setCursor(60, 6);
  oled.print("AWARDS");
  oled.drawFastHLine(0, 18, 128, SSD1306_WHITE);
  oled.setCursor(0, 24);
  oled.print(title);
  oled.setCursor(0, 38);
  oled.print(detail);
  oled.setCursor(0, 53);
  oled.print(hint);
  oled.display();
}

void showWifiPortal(WiFiManager*) {
  showWifiStatus("WiFi: Agua-Awards", String("Senha: ") + portalPassword, WiFi.softAPIP().toString());
  Serial.println("Portal Wi-Fi aberto. Confira o OLED.");
}

void configureWifi(bool forcePortal) {
  showWifiStatus("Conectando WiFi...", "Rede 2.4 GHz", "Aguarde");
  WiFi.mode(WIFI_STA);
  constexpr char alphabet[] = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (size_t i = 0; i < sizeof(portalPassword) - 1; ++i) {
    portalPassword[i] = alphabet[esp_random() % (sizeof(alphabet) - 1)];
  }
  if (forcePortal) {
    WiFi.disconnect(false, false);
    wifiManager.startConfigPortal(portalName, portalPassword);
  } else {
    wifiManager.autoConnect(portalName, portalPassword);
  }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
}

bool oledResponds(uint8_t address) {
  Wire.beginTransmission(address);
  return Wire.endTransmission() == 0;
}

uint8_t detectOledAddress() {
  if (oledResponds(0x3C)) return 0x3C;
  if (oledResponds(0x3D)) return 0x3D;
  return 0;
}
}

void setup() {
  Serial.begin(115200);
  delay(300);
  if (!Wire.begin(oledSda, oledScl, 100000)) {
    Serial.println("I2C: falha ao iniciar. Verifique GPIO 21 e 22 e reinicie.");
    return;
  }

  uint8_t address = detectOledAddress();
  while (!address) {
    Serial.println("OLED ausente em 0x3C/0x3D. Confira 3V3, GND, SDA 21 e SCL 22.");
    delay(3000);
    address = detectOledAddress();
  }
  if (!oled.begin(SSD1306_SWITCHCAPVCC, address, false, false)) {
    Serial.println("SSD1306: falha ao alocar memoria para a tela.");
    return;
  }
  Serial.printf("OLED: resposta I2C em 0x%02X. Confira a imagem.\n", address);
  displayReady = true;
  pinMode(bootButton, INPUT_PULLUP);
  wifiManager.setDebugOutput(false);
  wifiManager.setShowPassword(false);
  wifiManager.setConnectTimeout(15);
  wifiManager.setSaveConnectTimeout(20);
  wifiManager.setConfigPortalTimeout(600);
  wifiManager.setAPCallback(showWifiPortal);
  const char* menu[] = {"wifi", "exit"};
  wifiManager.setMenu(menu, 2);
  configureWifi(false);
}

void loop() {
  delay(100);
  if (!displayReady) return;
  static unsigned long releasedAt = millis();
  static bool waitForRelease = false;
  static String lastStatus;
  static unsigned long lastWifiRetry = 0;
  if (digitalRead(bootButton) == HIGH) {
    releasedAt = millis();
    waitForRelease = false;
  } else if (!waitForRelease && millis() - releasedAt >= 3000) {
    waitForRelease = true;
    configureWifi(true);
    lastStatus = "";
    releasedAt = millis();
  }
  if (WiFi.isConnected()) {
    const String ip = WiFi.localIP().toString();
    if (ip != lastStatus) {
      showWifiStatus("WiFi conectado", ip, "BOOT 3s: configurar");
      Serial.println("Wi-Fi conectado.");
      lastStatus = ip;
    }
    return;
  }
  if (lastStatus != "offline") {
    showWifiStatus("WiFi offline", "Reconectando...", "BOOT 3s: configurar");
    lastStatus = "offline";
    lastWifiRetry = millis();
  }
  if (millis() - lastWifiRetry >= 15000) {
    lastWifiRetry = millis();
    WiFi.reconnect();
  }
}
