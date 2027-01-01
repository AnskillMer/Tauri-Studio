# Tauri Studio 0.1.2 — итоговая ведомость проверок

Дата проверки: 31.12.2026. Среда: Linux, Node.js v22.24.0, npm 10.9.9, TypeScript 7.0.2, rustc/cargo 1.100.0, Google Chrome 156 (headless), `keytool` из OpenJDK.

## Этапы

Проект ограничен восемью этапами (см. [`STAGES.md`](STAGES.md)). Этапы 9+ не вводились. Версия продукта — `0.1.2` (патч-релиз с включением macOS/iOS как целей сборки проектов); версия формата проекта остаётся `0.1.0`.

## Что проверено и с каким результатом

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Строгая типизация | `npx tsc --noEmit` | без ошибок (код выхода 0) |
| Production-сборка фронтенда | `npm run build` (`tsc -b && vite build`) | успешно; предупреждение Vite о размере чанка Monaco — ожидаемо |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | успешно (код выхода 0), включая плагины `tauri-plugin-updater`, `tauri-plugin-process` и команды папок проекта |
| Автотесты | `npm test` (Vitest, 9 файлов, 61 тест) | все 61 прошли |
| Настройки | headless Chrome, `Ctrl+,` | ровно 70 параметров (`data-setting-key`), 10 разделов по 7 параметров + вкладка «Все параметры»; переключение компактной шапки, анимаций, статусбара и метаданных вида применяется сразу; «Сбросить всё» возвращает значения по умолчанию |
| Контекстные меню (ПКМ) | клики правой кнопкой по узлу, фону холста и вкладке экрана | меню узла — 15 пунктов и 4 разделителя, фон холста — 9 пунктов (включая переключатели сетки, линеек, привязок и «Настройки холста…»), вкладка экрана — 5 пунктов; `Escape` закрывает; у нижнего/правого края меню не выходит за экран |
| Политика платформ | менеджер сборки, менеджер подписей, `inspect_build_environment`, `verify_signing_setup`, `run_platform_build`, `build.yml`, `release.yml` | цели сборки и подписи проектов — Windows, Linux, Android, macOS и iOS; macOS/iOS требуют хоста macOS (iOS — с Xcode); ограничение до 2032 года относится только к самому приложению Tauri Studio, матрица его CI и релиза включает только Linux и Windows |
| Постоянная подпись Android | `SigningManager` → «Новый» → Android → «Сделать постоянным» | карточка постоянного профиля с alias `tauri-studio-release`, статусом «ключ не создан», предупреждениями; в браузере кнопка «Создать постоянный ключ» честно сообщает, что действие доступно только в настольном приложении |
| Параметры подписи в настройках | `signLockPermanent`, `signAutoLoadPermanent`, `signDefaultAlias`, `signKeyValidityYears` | защита блокирует alias до создания ключа; отключение автозагрузки останавливает сборку Android с постоянным профилем и понятным сообщением |
| Аргументы `keytool` | ручной запуск в `/tmp/opencode/keytest` (не в репозитории) | `keytool -genkeypair -keystore test.jks -storetype PKCS12 -storepass … -keypass … -alias tauri-studio-release -keyalg RSA -keysize 4096 -validity 9125 -dname 'CN=Tauri Studio, O=Tauri Studio, C=RU'` создаёт ключ; `keytool -list -v` показывает `SHA256: …` и срок до 2051 г. |
| Лицензия MPL-2.0 | `LICENSE`, `package.json`, `src-tauri/Cargo.toml`, окно «О Tauri Studio» | официальный текст MPL-2.0 (16727 байт), `"license": "MPL-2.0"` и `license = "MPL-2.0"`; в окне «О программе» указаны лицензия, репозиторий и релизы |
| Автообновление (браузер) | headless Chrome: «Справка → Проверить обновления…» | окно обновлений показывает честное сообщение «Доступно только в настольной версии»; кнопка обновления в верхней панели не появляется; ошибок страницы нет |
| Автообновление (сборка/конфигурация) | `tauri.conf.json`, `capabilities/default.json`, `main.rs`, `cargo check`, `updateNotes.test.ts` | публичный ключ и endpoint `releases/latest/download/latest.json` заданы; `createUpdaterArtifacts: true`, режим Windows `passive`; зарегистрированы плагины updater/process и разрешения `updater:default`, `process:allow-restart`; разбор двуязычных заметок и форматирование прогресса/ошибок покрыты тестами |
| Проект в папке (браузер) | headless Chrome: центр проектов, «Открыть папку проекта» с подменённым `showDirectoryPicker`, «Создать папку проекта» | раздел «Проект в папке» с полем названия и кнопками; открытие папки находит `*.tauri-studio.json`, загружает проект и показывает уведомление; создание папки честно сообщает, что доступно только в настольной версии; ошибок страницы нет |
| Проект в папке (логика и Rust) | `folderProject.test.ts`, `cargo check` | выбор файла по имени папки → `project.tauri-studio.json` → первый по алфавиту, очистка и проверка имени папки, соединение путей; команды `list_project_folder` и `create_project_folder` зарегистрированы и проходят проверку компилятора |
| Подтверждения и выбор папки (Linux, живое окно Tauri) | `npm run tauri dev` под X11, `xdotool`, снимки экрана | при несохранённых изменениях «Файл → Открыть папку проекта…» сначала показывает только нативное окно «Несохранённые изменения» с кнопками «Открыть папку» и «Отмена»; отмена не открывает выбор папки; после «Открыть папку» отдельно открывается GTK-диалог «Открыть папку проекта Tauri Studio»; отмена выбора возвращает приложение без повторного подтверждения; перекрытия диалогов нет |
| Release-конвейер | `python3` + PyYAML для `ci.yml`, `build.yml`, `release.yml`; `node --check scripts/publish-release.mjs`; сухой прогон `DRY_RUN=1` на макетах пакетов в `/tmp/opencode` | YAML и скрипт синтаксически корректны; `latest.json` содержит версию `0.1.2`, двуязычные заметки и 7 ключей платформ (`linux-x86_64`, `linux-x86_64-appimage`, `linux-x86_64-deb`, `linux-x86_64-rpm`, `windows-x86_64`, `windows-x86_64-nsis`, `windows-x86_64-msi`), пробелы в именах заменены на дефисы, рядом лежат `.sig` |
| Визуальная проверка | headless Chrome, скриншоты 1440×900, 1100, 900, 700, 430×844, 390×844 | базовые отступы: шапка 52 px, панель вида 44 px, без горизонтального переполнения; менеджер сборки и менеджер подписей без переполнения на всех ширинах; модальное окно настроек без переполнения на 390 px (боковая колонка превращается в горизонтальную ленту вкладок); окна обновлений, «О программе» и «Проект в папке» без ошибок в консоли |
| Целостность ZIP | `unzip -t` | архив без ошибок; `node_modules`, `dist`, `src-tauri/target`, `src-tauri/gen`, `*.tsbuildinfo`, `.git` не включены |

### Что покрывают автотесты

- `model.test.ts` — значения по умолчанию, стартовый проект (2 экрана, 3 правила, переменная `counter`), roundtrip JSON, размещение мобильного стартового макета в границах экрана, отказ при чужом формате и версии, миграция legacy-файла прототипа.
- `logic.test.ts` — все операторы `evaluateCondition`, каталог действий, `createAction`, `createCondition`, сводки действий.
- `signing.test.ts` — обязательные поля профилей, отсутствие паролей в `localStorage`, payload для Windows и iOS, поведение при отсутствии пароля, профили macOS и iOS доступны как цели подписи и не содержат ограничения до 2032 года, постоянный профиль Android: определение `isPermanentProfile`, alias по умолчанию, неизменяемость пути keystore, готовность после загрузки сохранённого ключа.
- `settings.test.ts` — ровно 70 параметров, 10 групп по 7, очистка и ограничение значений, сохранение и чтение из `localStorage`, применение к документу (`--ui-font-size`, `--r-*`, `--topbar-h`, `data-animations`, `data-focus-ring`, `data-compact-topbar`).
- `extensions.test.ts` — SemVer, приём и отклонение манифестов, прохождение каталога, отказ при конфликте, SHA-256 контрольная сумма.
- `generator.test.ts` — состав генерируемых файлов, экранирование `</script>`, реальная компиляция сгенерированных `App.tsx` + `runtime.tsx` бинарником `tsc --strict` (плюс негативный тест), JSON проекта и манифест.
- `updateNotes.test.ts` — разбор заметок на русскую и английскую части, преобразование в блоки, форматирование даты, размера и прогресса, понятные сообщения об ошибках, метаданные приложения и реальный файл `docs/releases/v0.1.2.md`.
- `folderProject.test.ts` — имя файла проекта, выбор файла в папке, предлагаемое и проверяемое имя папки, соединение путей.
- `confirm.test.ts` — подтверждение через `window.confirm` в браузере; в Tauri — ожидание нативного асинхронного `dialog.confirm` с передачей заголовка и подписей кнопок, `false` при отмене или ошибке диалога.

## Сборка на GitHub Actions

Репозиторий публичный: <https://github.com/AnskillMer/Tauri-Studio>, ветка `main`.

### Предыдущее состояние (коммит `60b590f`, до изменения политики платформ)

| Workflow | Run | Результат |
| --- | --- | --- |
| CI (`ci.yml`, push) | [52972429496](https://github.com/AnskillMer/Tauri-Studio/actions/runs/52972429496) | success: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, отдельный job `cargo check` |
| Build desktop bundles (`build.yml`, workflow_dispatch) | [52972435816](https://github.com/AnskillMer/Tauri-Studio/actions/runs/52972435816) | success (3 job: Linux, Windows, macOS) |

Тогда были собраны .deb/.rpm/.AppImage, NSIS/MSI и .dmg; пакеты были **без подписи**. macOS-артефакт относится к прежней матрице самого приложения Tauri Studio и в собственных релизах Studio больше не собирается; сборка проектов под macOS/iOS доступна в Studio на macOS.

### Состояние после настроек, меню ПКМ и постоянной подписи (коммит `fe72b16`)

Матрица `build.yml` сокращена до Linux x64 и Windows x64: собственное приложение Tauri Studio не выпускается для macOS до 2032 года; Android требует SDK/NDK и собирается локально по [`BUILDING-AND-SIGNING.md`](BUILDING-AND-SIGNING.md).

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [52993813913](https://github.com/AnskillMer/Tauri-Studio/actions/runs/52993813913) | success (оба job'а) | `npm ci`, `npm run typecheck`, `npm test` (36 тестов), `npm run build`; отдельный job — `cargo check` на Ubuntu 22.04 с системными зависимостями Tauri |
| Build desktop bundles (`build.yml`, workflow_dispatch) | [52993840085](https://github.com/AnskillMer/Tauri-Studio/actions/runs/52993840085) | success (Linux x64 и Windows x64) | `npm run tauri build` на runner'ах GitHub с новой матрицей без macOS |

Артефакты той сборки (хранились 14 дней): Linux x64 — .deb, .rpm, .AppImage; Windows x64 — NSIS-установщик и .msi.

### Релиз 0.1.0: MPL-2.0, автообновление, проекты в папке

Коммит: `e0dcd41`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53009231932](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53009231932) | success | `npm ci`, `npm run typecheck`, `npm test` (58 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.1.0`) | [53009258828](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53009258828) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.1.0> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.1.0_amd64.AppImage` (85,8 МБ), `Tauri-Studio_0.1.0_amd64.deb` (7,7 МБ), `Tauri-Studio-0.1.0-1.x86_64.rpm` (7,7 МБ), `Tauri-Studio_0.1.0_x64-setup.exe` (5,9 МБ), `Tauri-Studio_0.1.0_x64_en-US.msi` (7,3 МБ), их `.sig` и `latest.json`. Файл `latest.json` доступен по `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json`: версия `0.1.0`, 7 ключей платформ, непустые подписи (436–444 байта), заметки на русском и английском языках.

Исправления контекстного меню (`2040ff1`) и подтверждений с выбором папки (`814ae47`) вошли в перевыпуск `v0.1.0` (тег `cd5af0a`, run [53032656713](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53032656713)) и в релиз `0.1.1`.

### Релиз 0.1.1: исправления и автообновление

Коммит: `7e0282f`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53033035959](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53033035959) | success | `npm ci`, `npm run typecheck`, `npm test` (61 тест), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.1.1`) | [53033264076](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53033264076) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.1.1> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.1.1_amd64.AppImage` (85,8 МБ), `Tauri-Studio_0.1.1_amd64.deb` (7,7 МБ), `Tauri-Studio-0.1.1-1.x86_64.rpm` (7,7 МБ), `Tauri-Studio_0.1.1_x64-setup.exe` (5,9 МБ), `Tauri-Studio_0.1.1_x64_en-US.msi` (7,3 МБ), их `.sig` и `latest.json`. Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.1.1`, содержит версию `0.1.1`, 7 ключей платформ, непустые подписи (436–444 байта), ссылки на файлы `0.1.1` и двуязычные заметки с описанием исправлений.

### Релиз 0.1.2: macOS/iOS как цели сборки проектов

Коммит: `6bd2d1f`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53097738451](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53097738451) | success | `npm ci`, `npm run typecheck`, `npm test` (61 тест), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.1.2`) | [53097748188](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53097748188) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.1.2> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.1.2_amd64.AppImage` (85,8 МБ), `Tauri-Studio_0.1.2_amd64.deb` (7,7 МБ), `Tauri-Studio-0.1.2-1.x86_64.rpm` (7,7 МБ), `Tauri-Studio_0.1.2_x64-setup.exe` (5,9 МБ), `Tauri-Studio_0.1.2_x64_en-US.msi` (7,3 МБ), их `.sig` и `latest.json`. Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.1.2`, содержит версию `0.1.2`, 7 ключей платформ, непустые подписи (436–444 байта), ссылки на файлы `0.1.2` и двуязычные заметки с упоминанием macOS/iOS и ограничения до 2032 года.

## Что не проверялось

- **Нативные команды постоянного ключа** `ensure_permanent_android_key` и `load_permanent_android_key` не запускались в живом окне Tauri: проверены чтение кода и `cargo check`, а аргументы `keytool` — ручным запуском вне приложения. Генерация ключа кнопкой в настольной сборке требует отдельной проверки на машине с установленным JDK.
- **Нативные команды папок проекта** `list_project_folder` и `create_project_folder` не запускались в живом окне Tauri: проверены `cargo check`, логика выбора файла тестами и браузерный сценарий открытия папки с подменённым системным выбором; в живом окне проверено открытие самого системного выбора папки после подтверждения (выбор папки отменён). Создание папки и чтение реальной папки через Rust-команды требуют отдельной проверки в настольной сборке.
- **Автообновление end-to-end** не проверялось на живом настольном приложении: проверены конфигурация, права, `cargo check`, сборка с подписью в CI, содержимое `latest.json` (версия `0.1.2` новее `0.1.1`, endpoint перенаправляет на `v0.1.2`) и браузерное сообщение. Реальное скачивание, проверка подписи и установка обновления поверх установленной `0.1.1` требуют запуска установленного приложения.
- **Android APK/AAB** не собирались: нужны Android SDK/NDK и переменные среды.
- **`cargo tauri build` самой Tauri Studio** локально не запускался (в CI проверяется `cargo check` и десктопные пакеты через `tauri build`); `npm run tauri dev` на Linux запускался для проверки подтверждений и системного выбора папки.
- **Прочие нативные диалоги и Rust-команды из UI** (сохранение/открытие файла проекта, сборка, подпись, обновление) в живом окне Tauri не проверялись: их визуальные прогоны выполнены в браузере на `http://127.0.0.1:5173/`.
- **iOS/macOS** как цели проектов включены, но реальная сборка и подпись под них на хосте Linux не запускались: для macOS нужен хост macOS с Xcode, а macOS/iOS-артефакты в матрицу собственных релизов Tauri Studio (Linux x64 + Windows x64) не входят.

## Известные ограничения

- Постоянный ключ Android хранится в папке данных приложения (`signing/`), пароль — в `<id>.secrets.json` с правами `0600`; он не попадает в проект и `localStorage`. Защита пароля основана на правах файла ОС, без шифрования ключом ОС.
- Автообновление поддержано для Windows (установка NSIS) и Linux (AppImage). Пакеты `.deb` и `.rpm` встроенным обновлятором не заменяются; в браузере автообновление недоступно.
- Приватный ключ подписи обновлений и пароль хранятся только в секретах GitHub и локальной резервной копии вне репозитория; потеря ключа или пароля сделает невозможной доставку обновлений уже установленным приложениям.
- Установочные пакеты не имеют коммерческой подписи кода Windows/Android; подпись updater защищает доставку обновлений.
- В браузере менеджеры сборки и подписи не запускают команды; сохранение использует File System Access API (Chrome/Edge) или скачивание файла, автосохранение — `localStorage`. Создание папки проекта доступно только в настольной версии.
- Проверка окружения — диагностика наличия инструментов и переменных среды, а не полная проверка совместимости версий SDK.
- Обычные профили подписи не сохраняют пароли между сеансами; созданием сертификатов менеджер подписей не занимается.
- Пользовательский CSS применяется как есть.
- Маркетплейс расширений локальный: встроенный каталог и JSON-манифесты, без загрузки из сети.
- Проверка типов в редакторе Monaco ограничена синтаксисом.
- В узкой левой панели часть длинных названий компонентов в палитре сокращается многоточием.
