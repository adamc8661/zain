# Nasazení zain.cz na běžný PHP 8.2+ hosting

## 1. Požadavky hostingu
* PHP 8.2 nebo novější (rozšíření `pdo_mysql`, `gd`, `fileinfo`, `curl`, `mbstring`)
* MySQL 8.0 nebo MariaDB 10.6+
* HTTPS certifikát (Let's Encrypt) nasměrovaný na doménu `zain.cz`

## 2. Databáze (schema.sql)
1. V administraci hostingu (např. Wedos, Forpsi, Český hosting) vytvořte novou MySQL databázi s kódováním `utf8mb4_unicode_ci`.
2. V phpMyAdmin naimportujte soubor `schema.sql`. Vytvoří se všechny tabulky (`offers`, `reservations`, `waitlist`, `alerts`, `admins`) a 6 realistických ukázkových nabídek.

## 3. Konfigurace (config.php)
1. Nahrajte celý obsah složky přes FTP/SFTP do kořenového adresáře domény `zain.cz` (např. `www/`).
2. V `config.php` (nebo v proměnných prostředí serveru) nastavte:
   * údaje k databázi (`host`, `name`, `user`, `pass`)
   * bankovní `iban` a `account_cz` pro generování SPD QR kódů
   * `fio_api_token` z internetového bankovnictví Fio banky (pro automatické párování plateb)
   * volitelně `sms.gateway_url` a `sms.api_key` pro odesílání SMS upozornění majitelům
   * `cron_secret` (dlouhý náhodný řetězec, pokud budete cron spouštět přes URL místo CLI)
3. Zajistěte práva zápisu pro složky `uploads/` a `logs/` (`chmod 755`).

## 4. První přihlášení do administrace
* Otevřete `https://www.zain.cz/admin/login.php`.
* Při prvním spuštění se automaticky zobrazí formulář pro vytvoření prvního administrátorského účtu (heslo se uloží přes `password_hash`).

## 5. Nastavení Cron úloh
V administraci hostingu nastavte dvě pravidelné úlohy (každých 5 minut):

```cron
# Připomínky majitelům, expirace rezervací s noční pauzou a upozornění náhradníkům
*/5 * * * * /usr/bin/php /cesta/k/webu/cron_reminders_expire.php >/dev/null 2>&1

# Automatické párování příchozích plateb přes Fio API
*/5 * * * * /usr/bin/php /cesta/k/webu/cron_bank_sync.php >/dev/null 2>&1
```

Pokud váš sdílený hosting podporuje pouze HTTP cron, použijte URL s tajným klíčem:
* `https://www.zain.cz/cron_reminders_expire.php?secret=VAS_TAJNY_KLIC`
* `https://www.zain.cz/cron_bank_sync.php?secret=VAS_TAJNY_KLIC`
