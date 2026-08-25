# Публикация в Chrome Web Store

## 1. Подготовить аккаунт

1. Откройте страницу регистрации разработчика: <https://developer.chrome.com/docs/webstore/register/>.
2. Войдите в отдельный Google-аккаунт, который будет использоваться для публикации.
3. Подтвердите контактный email.
4. Примите соглашение разработчика и оплатите разовый регистрационный взнос, показанный Google.

## 2. Создать публичные страницы

Рекомендуемый вариант — публичный GitHub-репозиторий с содержимым этого publisher kit.

Публичный репозиторий проекта: <https://github.com/zeePakk/skipcue>.

Используйте следующие адреса:

- Privacy policy URL: <https://github.com/zeePakk/skipcue/blob/main/PRIVACY.md>;
- Support URL: <https://github.com/zeePakk/skipcue/issues>;
- Homepage URL: <https://github.com/zeePakk/skipcue>.

Эти страницы должны оставаться публичными всё время, пока расширение доступно в магазине.

## 3. Загрузить пакет

1. Откройте Chrome Web Store Developer Dashboard.
2. Нажмите **Add new item**.
3. Загрузите `release/skipcue-2.0.1.zip`.
4. Убедитесь, что панель распознала версию 2.0.1 и Manifest V3.

## 4. Заполнить карточку

1. Скопируйте английские тексты из `STORE_LISTING_EN.md`.
2. Добавьте русскую локализацию из `STORE_LISTING_RU.md`.
3. Выберите категорию **Tools / Инструменты**.
4. Загрузите изображения:
   - `store-assets/store-icon-128.png`;
   - `store-assets/screenshot-en-1280x800.png`;
   - `store-assets/screenshot-ru-1280x800.png`;
   - `store-assets/promo-small-440x280.png`.

## 5. Заполнить Privacy practices

Используйте ответы из `PRIVACY_DECLARATIONS.md`. Не указывайте, что расширение не обрабатывает содержимое сайта вообще: оно локально читает DOM видеоплеера для поиска кнопки пропуска. Важно одновременно указать, что эта информация не сохраняется и не передаётся.

## 6. Настроить распространение

Для первого релиза рекомендуется **Unlisted** и **Deferred publishing**. После одобрения установите магазинную сборку по ссылке, проверьте popup и несколько рекламных показов, затем переключите видимость на Public.

## 7. Отправить на проверку

1. Добавьте инструкции для ревьюера из `STORE_LISTING_EN.md`.
2. Ещё раз проверьте поддержку, privacy URL и контактный email.
3. Выберите **Submit for Review**.
4. После одобрения протестируйте staged-версию до публичного запуска.

Официальная инструкция Google: <https://developer.chrome.com/docs/webstore/publish/>.
