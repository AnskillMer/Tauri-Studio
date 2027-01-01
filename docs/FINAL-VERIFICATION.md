# Tauri Studio 0.2.2 — итоговая ведомость проверок

Дата проверки: 01.01.2027. Среда: Linux, Node.js v22.24.0, npm 10.9.9, TypeScript 7.0.2, rustc/cargo 1.100.0, Google Chrome 156 (headless), `keytool` из OpenJDK.

## Этапы

Проект ограничен восемью этапами (см. [`STAGES.md`](STAGES.md)). Этапы 9+ не вводились. Версия продукта — `0.2.2` (исправление ввода в поиске каталога; включает единый каталог пакетов, интеграций и адаптеров, иконки Lucide и реальную установку npm/Cargo в настольной оболочке); версия формата проекта остаётся `0.1.0`.

## Что проверено и с каким результатом

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Строгая типизация | `npx tsc --noEmit` | без ошибок (код выхода 0) |
| Production-сборка фронтенда | `npm run build` (`tsc -b && vite build`) | успешно; предупреждение Vite о размере чанка Monaco — ожидаемо |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | успешно (код выхода 0), включая плагины `tauri-plugin-updater`, `tauri-plugin-process` и команды папок проекта |
| Автотесты | `npm test` (Vitest, 15 файлов, 107 тестов) | все 107 прошли |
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
| Release-конвейер | `python3` + PyYAML для `ci.yml`, `build.yml`, `release.yml`; `node --check scripts/publish-release.mjs`; сухой прогон `DRY_RUN=1` на макетах пакетов в `/tmp/opencode` | YAML и скрипт синтаксически корректны; `latest.json` содержит версию `0.1.4`, двуязычные заметки и 7 ключей платформ (`linux-x86_64`, `linux-x86_64-appimage`, `linux-x86_64-deb`, `linux-x86_64-rpm`, `windows-x86_64`, `windows-x86_64-nsis`, `windows-x86_64-msi`), пробелы в именах заменены на дефисы, рядом лежат `.sig` |
| Визуальная проверка | headless Chrome, скриншоты 1440×900, 1100, 900, 700, 430×844, 390×844 | базовые отступы: шапка 52 px, панель вида 44 px, без горизонтального переполнения; менеджер сборки и менеджер подписей без переполнения на всех ширинах; модальное окно настроек без переполнения на 390 px (боковая колонка превращается в горизонтальную ленту вкладок); окна обновлений, «О программе» и «Проект в папке» без ошибок в консоли |
| npm-пакеты проекта (браузер) | headless Chrome: «Проект → Настройки проекта…», добавление `zustand@^5.0.0`, ввод `file:../evil`, удаление пакета | блок «npm-библиотеки проекта» показывает 3 пакета ядра; пользовательский пакет добавляется с пометкой «пакет проекта» и удаляется; некорректное имя отклоняется с понятной ошибкой; ошибок страницы нет |
| npm-пакеты проекта (сборка) | `npx tsc --noEmit`, `npm test`, `npm run build`, `cargo check` | без ошибок; 11 файлов, 77 тестов; Rust-оболочка принимает `npmDependencies`/`npmImports`, проверяет их и записывает в `package.json` и `src/main.tsx` |
| Целостность ZIP | `unzip -t` | архив без ошибок; `node_modules`, `dist`, `src-tauri/target`, `src-tauri/gen`, `*.tsbuildinfo`, `.git` не включены |

### Что покрывают автотесты

- `model.test.ts` — значения по умолчанию, стартовый проект (2 экрана, 3 правила, переменная `counter`, демонстрационная цепочка блоков «событие → журнал → переход», ровно одно увеличение счётчика), roundtrip JSON и `logicGraph`, проверка графа (ветвление условия, отказ при связи в событие, повторном входе, цикле, неверных портах, условии без выражения, неверном событии и отсутствующем экране перехода), пустой граф для старого файла, размещение мобильного стартового макета в границах экрана, отказ при чужом формате и версии, миграция legacy-файла прототипа.
- `blockLogic.test.ts` — фабрики блоков, позиционирование, поиск входящих и исходящих связей, проверка достижимости и совместимости портов, подключение и удаление связей, стартовая цепочка, структурная проверка графа.
- `runtimeGraph.test.ts` — выполнение графа событий, условий и действий, ветвление true/false, ограничение шагов и посещений, экспортированные helpers `graphWireFrom`, `graphStartBlocks`, `conditionOutputPort`.
- `align.test.ts` — выравнивание по шести направлениям и распределение по двум осям с равными промежутками и сохранением крайних элементов.
- `commands.test.ts` — каталог из 41 команды в 9 категориях, фильтрация по названию, категории, подсказке и ключевым словам.
- `logic.test.ts` — все операторы `evaluateCondition`, каталог действий, `createAction`, `createCondition`, сводки действий.
- `signing.test.ts` — обязательные поля профилей, отсутствие паролей в `localStorage`, payload для Windows и iOS, поведение при отсутствии пароля, профили macOS и iOS доступны как цели подписи и не содержат ограничения до 2032 года, постоянный профиль Android: определение `isPermanentProfile`, alias по умолчанию, неизменяемость пути keystore, готовность после загрузки сохранённого ключа.
- `settings.test.ts` — ровно 70 параметров, 10 групп по 7, очистка и ограничение значений, сохранение и чтение из `localStorage`, применение к документу (`--ui-font-size`, `--r-*`, `--topbar-h`, `data-animations`, `data-focus-ring`, `data-compact-topbar`).
- `extensions.test.ts` — SemVer, приём и отклонение манифестов, прохождение каталога, отказ при конфликте, SHA-256 контрольная сумма, автоподключение библиотек каталога, восстановление библиотек по ссылкам компонентов, установка зависимостей из каталога и отказ для неизвестной зависимости.
- `generator.test.ts` — состав генерируемых файлов, экранирование `</script>`, реальная компиляция сгенерированных `App.tsx` + `runtime.tsx` бинарником `tsc --strict` (плюс негативный тест), JSON проекта и манифест.
- `updateNotes.test.ts` — разбор заметок на русскую и английскую части, преобразование в блоки, форматирование даты, размера и прогресса, понятные сообщения об ошибках, метаданные приложения (`0.2.0`) и реальный файл `docs/releases/v0.2.0.md` (MPL-2.0, автообновление, npm-пакеты, 70 параметров, блочная логика, имена файлов `0.2.0`).
- `folderProject.test.ts` — имя файла проекта, выбор файла в папке, предлагаемое и проверяемое имя папки, соединение путей.
- `confirm.test.ts` — подтверждение через `window.confirm` в браузере; в Tauri — ожидание нативного асинхронного `dialog.confirm` с передачей заголовка и подписей кнопок, `false` при отмене или ошибке диалога.
- `guide.test.ts` — восемь шагов обучения, прогресс по реальному состоянию проекта, учёт подключённых библиотек и необязательного шага подписи.
- `npmPackages.test.ts` — проверка имён/версий/путей импорта npm-пакетов, разбор ввода, отказ при дубликатах и опасных значениях, объединение пакетов ядра, библиотек и проекта, конфликты версий и импортов, сохранение поля `npmPackages` в проекте и совместимость со старыми файлами без него, корректность записей встроенного каталога и поиск по нему.

### Релиз 0.1.3: умная установка окружения, автоподключение библиотек и обучение

Дата проверки: 01.01.2027. Новые возможности добавлены в существующие этапы 6–8; новых этапов и параметров настроек нет. Версия продукта — `0.1.3`.

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Строгая типизация и сборка | `npx tsc --noEmit`, `npm run build` | без ошибок, production-сборка успешна |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | успешно, без предупреждений; команды `plan_environment_install` и `install_environment_dependencies` зарегистрированы |
| Автотесты | `npm test` | 10 файлов, 69 тестов — все прошли |
| Обучение для новичков (браузер) | headless Chrome: первый запуск, гид, словарь, переходы | гид открывается сам в чистом профиле; 8 шагов; прогресс стартового проекта 5 из 7 обязательных (71 %); словарь из 10 терминов; переход «Открыть маркетплейс» закрывает гид и открывает маркетплейс; повторное открытие кнопкой «Обучение» работает; ошибок страницы нет |
| Автоподключение библиотек (браузер) | headless Chrome: чистый профиль, палитра | встроенный каталог подключён автоматически (2 расширения, 5 компонентов), в палитре пометка «Библиотеки подключены автоматически» |
| Умная установка (браузер) | headless Chrome: менеджер сборки → «Умная установка» | честное сообщение «Умная установка недоступна в браузере…» в ленте и журнале; ошибок страницы нет |
| Настройки | headless Chrome, `Ctrl+,` | по-прежнему ровно 70 параметров (`data-setting-key`) |
| Умная установка (desktop) | `cargo check`, разбор кода плана и команд | план и выполнение для Linux/Windows/macOS компилируются; реальный запуск установки пакетов не выполнялся, чтобы не менять систему |
| Финальная проверка версии 0.1.3 | `npx tsc --noEmit`, `npm test`, `cargo check`, `node --check scripts/publish-release.mjs` | без ошибок; 10 файлов, 69 тестов; Rust-оболочка версии 0.1.3 компилируется; скрипт публикации корректен |

### Релиз 0.1.4: npm-пакеты проекта

Дата проверки: 01.01.2027. Добавлена поддержка npm-пакетов проекта в существующем этапе 6 и в менеджере сборки; новых этапов и параметров настроек нет (по-прежнему 70 параметров). Версия продукта — `0.1.4`.

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Типы и тесты | `npx tsc --noEmit`, `npm test` | без ошибок; 11 файлов, 77 тестов |
| Сборка интерфейса | `npm run build` | Vite-сборка успешна |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | компилируется; проверка npm-имён/версий/импортов и генерация `package.json`/`main.tsx` |
| Интерфейс npm-пакетов | headless Chrome, «Проект → Расширения…» | подраздел «npm-пакеты проекта» добавлен в «Маркетплейс расширений» через общий компонент с настройками проекта; пакет `clsx@^2.1.1`, добавленный в расширениях, виден в настройках проекта; ошибок страницы нет |
| Финальная проверка версии 0.1.4 | `npx tsc --noEmit`, `npm test`, `npm run build`, `cargo check`, `node --check scripts/publish-release.mjs` | без ошибок; 11 файлов, 77 тестов; Rust-оболочка версии 0.1.4 компилируется |
| Проверка в живом окне и реальная сборка с npm-пакетом | не запускались | `npm install` с пользовательским пакетом и сборка Tauri в живом окне не выполнялись |

### Релиз 0.1.5: каталог npm-пакетов, ручное добавление, поиск

Дата проверки: 01.01.2027. Коммит: `69f6298`, тег `v0.1.5`. Версия продукта — `0.1.5`, новых этапов и параметров настроек нет (по-прежнему 70 параметров).

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Типы, тесты, сборка | `npx tsc --noEmit`, `npm test`, `npm run build` | без ошибок; 11 файлов, 79 тестов |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | компилируется; версия `tauri-studio` в `Cargo.lock` — `0.1.5` |
| Заметки релиза | `node --check scripts/publish-release.mjs`, тест заметок | `docs/releases/v0.1.5.md` содержит разделы «Русский» и «English», MPL-2.0, автообновление, npm-пакеты и 70 параметров; версия в `package.json`, `tauri.conf.json`, `Cargo.toml`, `meta.ts` — `0.1.5` |
| Каталог npm-пакетов | headless Chrome, «Проект → Расширения…» → «npm-пакеты проекта» | поиск «шрифты» показывает 2 из 7 записей (`@fontsource/inter`, `@fontsource/roboto`); кнопка «Добавить» добавляет пакет в проект, «Убрать» удаляет; ручное добавление `clsx@^2.1.1` работает и синхронизируется с настройками проекта; ввод `../evil` отклоняется с понятной ошибкой; ошибок страницы нет |
| Поиск расширений | headless Chrome, «Проект → Расширения…» | поиск «градиент» оставляет 1 из 2 расширений (счётчик `1/2`); несуществующий запрос показывает подсказку; очистка возвращает полный каталог |

### Релиз 0.2.0: блочная логика, палитра команд, Runtime, выравнивание

Дата проверки: 01.01.2027. Версия продукта — `0.2.0`, формат проекта остаётся `0.1.0`. Новые возможности добавлены в существующие этапы 1, 2, 5 и 6; новых этапов и параметров настроек нет (по-прежнему 70).

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Типы, тесты, сборка | `npx tsc --noEmit`, `npm test`, `npm run build` | без ошибок; 15 файлов, 107 тестов; production-сборка успешна |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | компилируется; версия `tauri-studio` в `Cargo.lock` — `0.2.0` |
| Блочная логика (браузер) | headless Chrome: «Логика → Блоки», добавление условия и действия, соединение порта «Истина» с новым действием | стартовый граф — 3 блока и 2 связи; после добавления — 5 блоков, после соединения — 3 связи, вход нового действия помечен как подключённый; ошибок страницы нет |
| Палитра команд (браузер) | headless Chrome: `Ctrl+Shift+P`, поиск «блоки», переход к команде | 41 команда, фокус в поле ввода, фильтр оставляет `view.logic.blocks`, команда открывает блочный редактор |
| Вкладка Runtime (браузер) | headless Chrome: палитра → «Код: Runtime» | вкладка Runtime активна, показан самодостаточный `src/runtime.tsx` (1189 строк), баннер и статус генератора видны |
| Выравнивание и распределение (браузер) | headless Chrome: выделение трёх компонентов в конструкторе | при одиночном выделении панели нет; при трёх — 8 кнопок выравнивания, распределение включено |
| Фокус в модальных окнах (браузер) | headless Chrome: стартовый гид, окно «О Tauri Studio», Tab и Escape | фокус внутри гида при первом запуске, Escape закрывает; у окна «О программе» `role="dialog"`, фокус внутри, Tab остаётся внутри, Escape закрывает |
| Предпросмотр и стартовый граф (браузер) | headless Chrome: предпросмотр, клик по кнопке «Начать работу» | открывается второй экран с текстом «Готово!» и «Нажатий: 1»; ошибок консоли и исключений нет |
| Заметки релиза | тест `updateNotes.test.ts`, `node --check scripts/publish-release.mjs` | `docs/releases/v0.2.0.md` содержит разделы «Русский» и «English», MPL-2.0, автообновление, npm-пакеты, 70 параметров, блочную логику и имена файлов `0.2.0` |
| Версии | поиск по репозиторию | `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, запись `tauri-studio` в `Cargo.lock`, `meta.ts`, интерфейс и документация — `0.2.0`; `0.1.5` осталось только в исторических заметках и ведомости |

Живое окно Tauri в этом релизе не перепроверялось: изменения интерфейса и логики проверены в headless Chrome на production-сборке, Rust-оболочка — через `cargo check`.

### Релиз 0.2.1: единый каталог, Lucide, адаптеры компонентов

Дата проверки: 01.01.2027. Версия продукта — `0.2.1`, формат проекта остаётся `0.1.0`. Новые возможности добавлены в существующие этапы 1, 2, 3, 5, 6, 7 и 8; новых этапов и параметров настроек нет (по-прежнему 70).

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Типы, тесты, сборка | `npx tsc --noEmit`, `npm test`, `npm run build` | без ошибок; 21 файл, 166 тестов; production-сборка успешна (предупреждение Vite о размере чанка) |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | компилируется; команды `catalog_install_npm`, `catalog_remove_npm`, `catalog_install_crate`, `catalog_remove_crate` зарегистрированы; версия `tauri-studio` в `Cargo.lock` — `0.2.1` |
| Каталог: поиск и детали (браузер) | headless Chrome на production-сборке: npm `lodash`, crates.io `serde`, интеграции Tauri «файловая» | найдены реальные карточки; у lodash показан план `npm install --ignore-scripts`, у Tauri-интеграции — `cargo add tauri-plugin-fs@2`, npm-пакет и разрешение `fs:default`; в браузере установка npm/Cargo отключена с пояснением |
| Каталог: адаптеры и компоненты (браузер) | headless Chrome: подключение Recharts, импорт пользовательского JSON-адаптера `com.example.banner`, разделы «Установленные», «Избранное», «История» | Recharts подключён после подтверждения и виден в «Установленных», пользовательский адаптер появился в «Компонентах», lodash — в «Избранном», история содержит запись |
| Каталог: палитра, холст и перезагрузка (браузер) | headless Chrome: поиск Recharts в палитре, добавление на холст, перезагрузка страницы | узел добавлен (5 → 6), после перезагрузки адаптер и узел восстановлены из автосохранения; ошибок консоли и исключений нет |
| Визуальная проверка каталога | скриншоты 1440×960 и 780×900 | сайдбар, карточки и детальная страница читаемы; на 780 px сайдбар перестраивается в горизонтальные вкладки |
| Заметки релиза | тест `updateNotes.test.ts`, `node --check scripts/publish-release.mjs` | `docs/releases/v0.2.1.md` содержит разделы «Русский» и «English», MPL-2.0, автообновление, npm-пакеты, 70 параметров, единый каталог, Lucide и имена файлов `0.2.1` |
| Версии | поиск по репозиторию | `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, запись `tauri-studio` в `Cargo.lock`, `meta.ts`, интерфейс и документация — `0.2.1`; `0.2.0` осталось только в исторических заметках и ведомости |

Не проверялось в этом релизе: реальная установка и удаление пакетов через Rust-команды `catalog_*` в живом окне нативной оболочки (проверены `cargo check` и браузерный сценарий, где установка отключена по замыслу); GitHub API без токена ограничен по частоте запросов; внешние компоненты Recharts в предпросмотре Studio показывают заглушку до сборки; Linux-сборка не запускала установку пакетов.

### Релиз 0.2.2: исправление ввода в поиске каталога

Дата проверки: 01.01.2027. Версия продукта — `0.2.2`, формат проекта остаётся `0.1.0`. Новых этапов и параметров настроек нет (по-прежнему 70).

| Проверка | Команда / способ | Результат |
| --- | --- | --- |
| Типы, тесты, сборка | `npx tsc --noEmit`, `npm test`, `npm run build` | без ошибок; 21 файл, 166 тестов; production-сборка успешна |
| Rust-оболочка | `cargo check --manifest-path src-tauri/Cargo.toml` | компилируется; версия `tauri-studio` в `Cargo.lock` — `0.2.2` |
| Ввод в поиске каталога (браузер) | headless Chrome на production-сборке: посимвольный ввод `serde` с паузой 60 мс и `lodash` с паузой 700 мс | фокус остаётся в поле поиска на каждом символе, строка набирается целиком, результаты приходят по полному запросу; ошибок консоли нет |
| Заметки релиза | тест `updateNotes.test.ts`, `node --check scripts/publish-release.mjs` | `docs/releases/v0.2.2.md` содержит разделы «Русский» и «English», MPL-2.0, автообновление, npm-пакеты, 70 параметров, единый каталог, Lucide и имена файлов `0.2.2` |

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

### Релиз 0.1.3: умная установка, автоподключение библиотек, обучение

Коммит: `561f216`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53107628021](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53107628021) | success | `npm ci`, `npm run typecheck`, `npm test` (69 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.1.3`) | [53107633777](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53107633777) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.1.3> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.1.3_amd64.AppImage` (85,9 МБ), `Tauri-Studio_0.1.3_amd64.deb` (7,8 МБ), `Tauri-Studio-0.1.3-1.x86_64.rpm` (7,8 МБ), `Tauri-Studio_0.1.3_x64-setup.exe` (5,9 МБ), `Tauri-Studio_0.1.3_x64_en-US.msi` (7,3 МБ), их `.sig` и `latest.json`. Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.1.3`, содержит версию `0.1.3`, 7 ключей платформ, непустые подписи (436–444 байта), ссылки на файлы `0.1.3` и двуязычные заметки с упоминанием умной установки, автоподключения библиотек, обучения для новичков и лицензии MPL-2.0.

### Релиз 0.1.4: npm-пакеты проекта

Коммит: `457fdf7`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53118437813](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53118437813) | success | `npm ci`, `npm run typecheck`, `npm test` (77 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.1.4`) | [53118442730](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53118442730) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.1.4> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.1.4_amd64.AppImage` (85,9 МБ), `Tauri-Studio_0.1.4_amd64.deb` (7,8 МБ), `Tauri-Studio-0.1.4-1.x86_64.rpm` (7,8 МБ), `Tauri-Studio_0.1.4_x64-setup.exe` (5,9 МБ), `Tauri-Studio_0.1.4_x64_en-US.msi` (7,3 МБ), их `.sig` и `latest.json` (10345 байт). Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.1.4`, содержит версию `0.1.4`, 7 ключей платформ, непустые подписи (436–444 байта), ссылки на файлы `0.1.4` и двуязычные заметки с упоминанием npm-пакетов, 70 параметров и лицензии MPL-2.0.

### Релиз 0.1.5: каталог npm-пакетов, ручное добавление, поиск

Коммит: `69f6298`, тег `v0.1.5`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53121816886](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53121816886) | success | `npm ci`, `npm run typecheck`, `npm test` (79 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.1.5`) | [53121821768](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53121821768) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.1.5> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.1.5_amd64.AppImage` (85 891 576 байт), `Tauri-Studio_0.1.5_amd64.deb` (7 793 230 байт), `Tauri-Studio-0.1.5-1.x86_64.rpm` (7 800 784 байта), `Tauri-Studio_0.1.5_x64-setup.exe` (5 915 584 байта), `Tauri-Studio_0.1.5_x64_en-US.msi` (7 327 744 байта), их `.sig` и `latest.json` (11 071 байт). Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.1.5`, содержит версию `0.1.5`, 7 ключей платформ, непустые подписи (436–444 байта), ссылки на файлы `0.1.5` и двуязычные заметки с упоминанием npm-пакетов, 70 параметров и лицензии MPL-2.0.

### Релиз 0.2.0: блочная логика, палитра команд, Runtime, выравнивание

Коммит: `41d0b27`, тег `v0.2.0`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53134903057](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53134903057) | success | `npm ci`, `npm run typecheck`, `npm test` (15 файлов, 107 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.2.0`) | [53134907912](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53134907912) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.2.0> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.2.0_amd64.AppImage` (85 903 864 байта), `Tauri-Studio_0.2.0_amd64.deb` (7 807 684 байта), `Tauri-Studio-0.2.0-1.x86_64.rpm` (7 813 878 байт), `Tauri-Studio_0.2.0_x64-setup.exe` (5 930 057 байт), `Tauri-Studio_0.2.0_x64_en-US.msi` (7 340 032 байта), их `.sig` (436–444 байта) и `latest.json` (13 040 байт). Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.2.0`, содержит версию `0.2.0`, 7 ключей платформ (`linux-x86_64`, `linux-x86_64-appimage`, `linux-x86_64-deb`, `linux-x86_64-rpm`, `windows-x86_64`, `windows-x86_64-nsis`, `windows-x86_64-msi`), непустые подписи, ссылки на файлы `0.2.0` и двуязычные заметки с упоминанием блочной логики, 70 параметров и лицензии MPL-2.0.

### Релиз 0.2.1: единый каталог, Lucide, адаптеры компонентов

Коммит: `77cbbb1`, тег `v0.2.1`.

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push) | [53153932265](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53153932265) | success | `npm ci`, `npm run typecheck`, `npm test` (21 файл, 166 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.2.1`) | [53153932274](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53153932274) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.2.1> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.2.1_amd64.AppImage` (86 018 552 байта), `Tauri-Studio_0.2.1_amd64.deb` (7 938 648 байт), `Tauri-Studio-0.2.1-1.x86_64.rpm` (7 946 582 байта), `Tauri-Studio_0.2.1_x64-setup.exe` (6 032 161 байт), `Tauri-Studio_0.2.1_x64_en-US.msi` (7 479 296 байт), их `.sig` (436–444 байта) и `latest.json` (14 247 байт). Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` перенаправляет на `v0.2.1`, содержит версию `0.2.1`, 7 ключей платформ (`linux-x86_64`, `linux-x86_64-appimage`, `linux-x86_64-deb`, `linux-x86_64-rpm`, `windows-x86_64`, `windows-x86_64-nsis`, `windows-x86_64-msi`), непустые подписи, ссылки на файлы `0.2.1` и двуязычные заметки с упоминанием единого каталога, Lucide, 70 параметров и лицензии MPL-2.0.

### Релиз 0.2.2: исправление ввода в поиске каталога

Коммит: `45e705b`, тег `v0.2.2` (уточнение заметок — `ae0e4ca`).

| Workflow | Run | Результат | Что подтверждено |
| --- | --- | --- | --- |
| CI (`ci.yml`, push `ae0e4ca`) | [53156457448](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53156457448) | success | `npm ci`, `npm run typecheck`, `npm test` (21 файл, 166 тестов), `npm run build`, `cargo check` |
| Release (`release.yml`, тег `v0.2.2`) | [53156303516](https://github.com/AnskillMer/Tauri-Studio/actions/runs/53156303516) | success (Linux x64, Windows x64, публикация) | сборка Linux x64 (deb, rpm, AppImage) и Windows x64 (NSIS, MSI) с подписью updater; публикация GitHub Release из `scripts/publish-release.mjs` |

Опубликованный релиз: <https://github.com/AnskillMer/Tauri-Studio/releases/tag/v0.2.2> (не черновик и не предрелиз). В нём 11 ассетов: `Tauri-Studio_0.2.2_amd64.AppImage` (86022648 байт), `Tauri-Studio_0.2.2_amd64.deb` (7938770 байт), `Tauri-Studio-0.2.2-1.x86_64.rpm` (7946729 байта), `Tauri-Studio_0.2.2_x64-setup.exe` (6029849 байт), `Tauri-Studio_0.2.2_x64_en-US.msi` (7479296 байт), их `.sig` и `latest.json` (9147 байт). Проверено, что `https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json` отдаёт версию `0.2.2` и 7 платформ с непустыми подписями.

## Что не проверялось

- **Нативные команды постоянного ключа** `ensure_permanent_android_key` и `load_permanent_android_key` не запускались в живом окне Tauri: проверены чтение кода и `cargo check`, а аргументы `keytool` — ручным запуском вне приложения. Генерация ключа кнопкой в настольной сборке требует отдельной проверки на машине с установленным JDK.
- **Нативные команды папок проекта** `list_project_folder` и `create_project_folder` не запускались в живом окне Tauri: проверены `cargo check`, логика выбора файла тестами и браузерный сценарий открытия папки с подменённым системным выбором; в живом окне проверено открытие самого системного выбора папки после подтверждения (выбор папки отменён). Создание папки и чтение реальной папки через Rust-команды требуют отдельной проверки в настольной сборке.
- **Автообновление end-to-end** не проверялось на живом настольном приложении: проверены конфигурация, права, `cargo check`, сборка с подписью в CI, содержимое `latest.json` (версия `0.2.0` новее `0.1.5`, endpoint перенаправляет на `v0.2.0`) и браузерное сообщение. Реальное скачивание, проверка подписи и установка обновления поверх установленной `0.1.5` требуют запуска установленного приложения.
- **Android APK/AAB** не собирались: нужны Android SDK/NDK и переменные среды.
- **`cargo tauri build` самой Tauri Studio** локально не запускался (в CI проверяется `cargo check` и десктопные пакеты через `tauri build`); `npm run tauri dev` на Linux запускался для проверки подтверждений и системного выбора папки.
- **Умная установка окружения** проверена компиляцией Rust-команд и браузерным сообщением; реальная установка пакетов через `apt-get`/`winget`/`brew` в живом окне не запускалась, чтобы не менять систему и не требовать прав администратора. На Linux без root/`pkexec`/`sudo` без пароля шаг честно завершается ошибкой.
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
