# Політика конфіденційності — Швидкі Плитки

**Останнє оновлення:** 28 червня 2026

## Коротко

Розширення **Швидкі Плитки** («Quick Tiles») зберігає ваші дані **лише локально** у браузері Google Chrome. Ми **не збираємо**, **не передаємо** і **не продаємо** персональні дані.

## Які дані зберігаються

У локальному сховищі Chrome (`chrome.storage.local`) зберігаються:

- назви та URL ваших плиток (закладок);
- групи та їх іконки;
- налаштування вигляду інтерфейсу;
- резервні копії, які ви експортуєте вручну.

Ці дані доступні лише на вашому пристрої в межах вашого профілю Chrome.

## Які дозволи використовуються

### `storage`
Для збереження плиток, груп і налаштувань на вашому пристрої.

### `tabs`
Для читання URL і favicon **відкритих вкладок**, щоб автоматично оновлювати іконки плиток, якщо ви відвідуєте відповідний сайт. Жодна інформація з вкладок не надсилається назовні.

### `favicon`
Для отримання іконок сайтів через вбудований API Chrome (`chrome-extension://…/_favicon/`).

## Мережеві запити

Розширення **не має власного сервера** і не відстежує користувачів.

При відображенні іконок плиток браузер може завантажувати зображення з:

- URL сайтів, які ви додали (favicon, apple-touch-icon тощо);
- публічних сервісів favicon (Google, DuckDuckGo) — лише як резервний варіант.

Ці запити ініціюються **лише для відображення іконок**, які ви самі додали.

## Експорт і імпорт

Функція резервного копіювання створює JSON-файл **на вашому комп'ютері**. Розширення не завантажує цей файл автоматично в хмару.

## Діти

Розширення не спрямоване на дітей до 13 років і свідомо не збирає дані дітей.

## Зміни політики

Актуальна версія цієї політики зберігається в репозиторії проєкту.

## Контакт

Питання щодо конфіденційності — через Issues репозиторію.

---

# Privacy Policy — Quick Tiles (English)

**Last updated:** June 28, 2026

Quick Tiles stores all user data locally in Chrome (`chrome.storage.local`). We do not collect, transmit, or sell personal data.

Permissions used:
- **storage** — save tiles and settings locally
- **tabs** — read favicons from open tabs to auto-update tile icons (no external transmission)
- **favicon** — Chrome favicon API for site icons

The extension has no backend server and no analytics. Icon images may be loaded from user-specified websites or public favicon services for display purposes only.

Backup export creates a local JSON file on your device; nothing is uploaded automatically.
