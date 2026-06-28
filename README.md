# Швидкі Плитки

Розширення Chrome для швидкого доступу до сайтів через настроювану панель плиток у панелі інструментів.

<img width="424" height="464" alt="image" src="https://github.com/user-attachments/assets/cdd67213-8826-4e28-9418-97a4646b0f75" />
<img width="425" height="577" alt="image" src="https://github.com/user-attachments/assets/ab2fae63-1176-4036-bbbf-0663f5d0ec40" />
<img width="423" height="500" alt="image" src="https://github.com/user-attachments/assets/b56e4484-3b0d-4aad-b048-527a6f245de6" />


## Можливості

- Плитки та список
- Групи з фільтрацією
- Пошук за назвою або URL
- Drag-and-drop у режимі редагування
- Авто-оновлення favicon з відкритих вкладок
- Налаштування вигляду
- Експорт/імпорт конфігурації (JSON)

## Локальний запуск

1. Відкрийте Chrome → `chrome://extensions`
2. Увімкніть **Режим розробника**
3. **Завантажити розпаковане** → виберіть папку проєкту
4. Закріпіть іконку на панелі інструментів

## Збірка ZIP (опційно)

```powershell
.\scripts\package-extension.ps1
```

Архів з’явиться в `dist/`.

## Структура

```
manifest.json
background.js
popup.html / popup.js
styles.css
lib/shared.js
group-modal.html
_locales/
icons/
```

## Дозволи

| Дозвіл | Навіщо |
|--------|--------|
| `storage` | Локальне зберігання плиток і налаштувань |
| `tabs` | Favicon з відкритих вкладок для авто-іконок |
| `favicon` | API favicon Chrome |

Детальніше — [PRIVACY.md](PRIVACY.md).
