<?php
declare(strict_types=1);

date_default_timezone_set('Europe/Prague');

return [
    'app_url' => rtrim((string)(getenv('ZAIN_APP_URL') ?: 'https://www.zain.cz'), '/'),
    'site_name' => 'zain.cz',
    'site_subtitle' => 'Last minute úniky z města',

    // Databáze MySQL / MariaDB
    'db' => [
        'host' => (string)(getenv('ZAIN_DB_HOST') ?: '127.0.0.1'),
        'port' => (int)(getenv('ZAIN_DB_PORT') ?: 3306),
        'name' => (string)(getenv('ZAIN_DB_NAME') ?: 'zain_cz'),
        'user' => (string)(getenv('ZAIN_DB_USER') ?: 'zain_user'),
        'pass' => (string)(getenv('ZAIN_DB_PASS') ?: ''),
        'charset' => 'utf8mb4',
    ],

    // Bankovní účet pro SPD QR kódy a doklady
    'bank' => [
        'iban' => (string)(getenv('ZAIN_BANK_IBAN') ?: 'CZ6520100000002401234567'),
        'account_cz' => (string)(getenv('ZAIN_BANK_ACCOUNT_CZ') ?: '2401234567/2010'),
        'company_name' => (string)(getenv('ZAIN_COMPANY_NAME') ?: 'zain.cz s.r.o.'),
        'company_ico' => (string)(getenv('ZAIN_COMPANY_ICO') ?: '12345678'),
        'vat_note' => 'Nejsme plátci DPH',
    ],

    // Provize a slevová politika
    'pricing' => [
        'min_discount_percent' => 20,
        'deposit_rate' => 0.12,
        'min_deposit_czk' => 500,
    ],

    // Dynamické časové limity a noční pauza
    'deadlines' => [
        'night_pause_start_hour' => 21, // Od 21:00 odpočet stojí
        'night_pause_end_hour' => 8,    // Pokračuje v 08:00
        'owner_standard_hours' => 6,    // Nástup za 2 a více dnů
        'owner_standard_reminder_hours' => 2,
        'owner_urgent_hours' => 3,      // Nástup dnes nebo zítra (do 24 h)
        'owner_urgent_reminder_hours' => 1,
        'guest_payment_hours' => 3,     // Denní čas na úhradu QR kódu
        'guest_night_confirm_hour' => 10, // Při potvrzení po 21:00 splatnost do 10:00 ráno
    ],

    // Fio bankovní API token (pro cron_bank_sync.php)
    'fio_api_token' => (string)(getenv('ZAIN_FIO_API_TOKEN') ?: ''),

    // E-mail a SMS brána
    'mail' => [
        'from_email' => (string)(getenv('ZAIN_MAIL_FROM') ?: 'rezervace@zain.cz'),
        'from_name' => 'zain.cz',
    ],
    'sms' => [
        'gateway_url' => (string)(getenv('ZAIN_SMS_URL') ?: ''),
        'api_key' => (string)(getenv('ZAIN_SMS_KEY') ?: ''),
    ],

    // Tajný klíč pro spouštění cronu přes HTTP (volitelně; lépe spouštět z CLI)
    'cron_secret' => (string)(getenv('ZAIN_CRON_SECRET') ?: ''),
];
