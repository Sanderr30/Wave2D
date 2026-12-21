# Проверка Wave2D

[Репетиция](DEFENSE.md) · [Физика](PHYSICS.md) · [Установка](DEPLOY.md) · [GitHub Actions](https://github.com/Sanderr30/Wave2D/actions/workflows/check.yml)

## Что проверено 21 декабря 2026 года

На macOS с Apple Silicon использовались Node.js 24, Go 1.27.5, Docker 29.8.2 и Compose 5.5.1. Каждый браузер проходил один и тот же набор. Повторные запуски в число сценариев не включены.

| Проверка | Результат |
| --- | --- |
| Сборка и тесты TypeScript | Сборка прошла, 177 тестов прошли |
| Go API | `go vet` и `go test -race` прошли, 66 проверок с подтестами |
| Python и сравнение с TypeScript | 11 тестов прошли. Сопоставлены 368 состояний, максимальное абсолютное расхождение плотности меньше 5,9 × 10⁻⁸ |
| [Сайт и API](web/e2e/) | 101 сценарий в Chromium и 101 в WebKit |
| [Установка Docker](web/classroom/) | 56 сценариев в Chromium и 56 в WebKit, включая два варианта защиты |
| Перезапуск | [Три прерывания сервера](integration/room-recovery.mjs), восстановление QR, изображения, кода входа, ответа и отчёта |
| Помощник | [Пять вариантов конфигурации](integration/provider-check.mjs) с локальной заменой сервиса |
| HTTPS | Caddy, локальный сертификат, TLS 1.3, графика WebGL, Web Worker, публикация с GIF и вход по QR |
| Зависимости | `npm audit` и проверки модулей Go для API и бинарников в образах прошли на дату запуска |

**Показ с ноутбука.** [Сценарий Playwright](web/classroom/defense.spec.ts) берёт [тот же файл](examples/wave2d-defense.json), что и оператор. Оба варианта, из черновика и из публикации, пройдены в Chromium и WebKit. Ведущий открывал адрес локальной сети и переходил к входу на `127.0.0.1`. Участники подключались по адресу из пикселей QR. Отдельно проверены обычная вкладка ведущего и вход с сетевого адреса.

- Десять слайдов на экране 1280 × 720, два отдельных профиля с окнами шириной 320 и 390 пикселей.
- В студенческой публикации отсутствуют оба вопроса. В первой комнате участники получают разные учебные ИСУ. На шестом слайде группа продолжает отвечать в той же комнате.
- После перезагрузки участника ответ остаётся принятым. После перезагрузки ведущего на втором вопросе сохраняются QR и номер раунда. В CSV сверены заголовки, четыре строки, выбранные варианты, правильность и источник номера ИСУ.
- Для скрещённых фильтров проверены ноль без среднего фильтра, 1/8 при 45° и 3/32 при 30° и 60°. В сцене с двумя щелями проверены появление поля, изменение ширины щелей и ход времени.

**Проверка по таймеру.** В отдельном прогоне на 1366 × 768 оператор работал с черновиком в полноэкранном режиме. Первый QR открылся на 0:55, второй вопрос — в той же комнате на 2:45. На 3:23 скачана таблица. В опыте с двумя щелями за 12 секунд расчёт дошёл до t = 0,668. На 5:06 оператор вернулся в редактор, на 5:40 открыл последний слайд. Прогон занял 6 минут. Указано время действий браузера. Прочитать текст вслух с командой стоит отдельно.

**Перезапуск между ответами.** В автономной сборке проверены четыре остановки сервера с перезапуском в той же папке. В каждом из двух раундов черновика и публикации процесс прерывался после принятия первого ответа. Сохранились QR, учебные ИСУ и выбор первого участника. После восстановления второй участник смог ответить. Обе таблицы содержали все четыре ответа.

**Режим разработки.** Временная копия на macOS в `/private/tmp` открыла редактор через Vite. Для черновика и публикации пройдены оба голосования. [Отдельный тест](web/tests/dev-server.test.ts) проверяет, что ограничения рабочих каталогов действуют внутри приложения и не блокируют весь проект из-за названия родительской папки.

**Нагрузка.** [Имитатор группы](integration/classroom-check.mjs) провёл по два раунда на 250 участников с открытым входом и с личными кодами. По HTTP и через HTTPS на порту хоста запросы выполнялись группами по 25. В отдельном прогоне через Caddy внутри сети Docker все 250 клиентов работали одновременно. В обоих вариантах первого раунда ответы распределились как 83, 84 и 83, во втором принято 250 голосов за третий вариант. В режиме с кодами каждый участник получил GIF.

**Границы проверки.** Эмуляция браузеров и HTTP-клиентов не измеряет доступность Wi-Fi в аудитории. Локальный TLS проверялся с временным центром сертификации и уже собранными образами. Выпуск публичного сертификата, реальный ITMO ID, внешний провайдер и запись оценок в журнал в этот прогон не входили. Ограничения физических моделей указаны в [отдельном отчёте](PHYSICS.md).

## Как повторить

Команды выполняются из корня репозитория в чистом окружении. Для проверки потребуются Node.js 24, Go 1.27.5+, Python с venv и для контейнерной части Docker Compose. CI выполняет [этот набор проверок](.github/workflows/check.yml) на Ubuntu с Chromium и Firefox.

```sh
npm --prefix web ci
npm --prefix web audit
npm --prefix web test
go -C api vet ./...
go -C api test -race -count=1 ./...
(cd web && npx playwright install chromium webkit)
npm --prefix web run test:e2e
(cd web && npx playwright test --browser=webkit)
mkdir -p bin
go -C api build -o ../bin/wave2d .
node integration/provider-check.mjs
node integration/room-recovery.mjs
```

Для [численной проверки](PHYSICS.md#как-повторить) после установки зависимостей браузерной части выполните

```sh
python3 -m venv sandbox/.venv
sandbox/.venv/bin/python -m pip install -r sandbox/requirements.txt
MPLBACKEND=Agg sandbox/.venv/bin/python -m pytest -q sandbox
MPLBACKEND=Agg sandbox/.venv/bin/python sandbox/compare_web.py
MPLBACKEND=Agg sandbox/.venv/bin/python sandbox/check_convergence.py
```

### Репетиция в локальной сети

Подключитесь к сети с частным IPv4. Используйте пустое хранилище и свободный порт. Тест публикует копию лекции и создаёт комнаты.

```sh
WAVE2D_SLIDES_DIR="$(mktemp -d)" HOST=0.0.0.0 PORT=18173 ./start-defense.sh
```

Во втором терминале выполните

```sh
WAVE2D_TEST_LAN=1 WAVE2D_TEST_PORT=18173 npm --prefix web run test:classroom -- defense.spec.ts
```

Для повторения в WebKit добавьте `--browser=webkit` после `defense.spec.ts`. Остановите временный сервер с помощью Ctrl+C. Перед занятием проверьте реальный телефон в аудитории по [памятке](DEFENSE.md#до-выхода-к-проектору).

### Чистая установка в Docker

Выполняйте весь блок в отдельной оболочке. Он создаёт собственный проект и удаляет только его тестовые тома при выходе. Не используйте рабочие данные. Между группами сценариев перезапускается API, чтобы сбросить ограничение частоты создания новых комнат.

```sh
(
  set -eu
  export COMPOSE_PROJECT_NAME="wave2d-qa-$$" COMPOSE_FILE=compose.yaml:compose.local.yaml
  export COMPOSE_ENV_FILES=/dev/null WAVE2D_TEST_PORT=18880 WAVE2D_PORT=18880 WAVE2D_BIND=127.0.0.1
  export WAVE2D_AI_PROVIDER=off WAVE2D_AI_KEY='' WAVE2D_IDENTITY_KEY='' WAVE2D_ADMIN_ISU=''
  export WAVE2D_PUBLIC_URL='' CLASSROOM_ALLOWED_ORIGINS='' WAVE2D_TEST_BATCH=25
  unset WAVE2D_TEST_LAN WAVE2D_TEST_PREFIX WAVE2D_TEST_HTTPS WAVE2D_TEST_HOST_PORT WAVE2D_TEST_TICKETS
  trap 'docker compose down --volumes' EXIT
  docker compose up -d --wait --wait-timeout 180 --build
  node integration/smoke.mjs http://127.0.0.1:18880/
  node integration/classroom-check.mjs
  WAVE2D_TEST_TICKETS=1 node integration/classroom-check.mjs
  run_suite() {
    docker compose restart classroom
    docker compose up -d --wait --no-build --wait-timeout 60 classroom
    npm --prefix web run test:classroom -- --browser=chromium "$@"
  }
  authors='(editor|studio|feedback|access)\.spec\.ts'
  live='(audience|defense)\.spec\.ts'
  run_suite --grep="$authors"
  run_suite --grep-invert="$authors|$live"
  run_suite --grep="$live"
)
```

В Docker Desktop перед сборкой проверьте место на виртуальном диске. При переполнении томов сервер не сможет подтвердить запись лекции и голосов. См. [диагностику](DEPLOY.md#диагностика).

## Как повторить проверку HTTPS

Для [автономного стенда Caddy](integration/check-https.sh) освободите порты 18085, 18086 и 18446. Скрипт создаёт временные контейнеры, доверяет сертификату только в тестовом процессе и удаляет тестовые тома после проверки.

```sh
tools_dir="$(mktemp -d)"
GOBIN="$tools_dir" go -C api install golang.org/x/vuln/cmd/govulncheck@v1.11.0
WAVE2D_GOVULNCHECK="$tools_dir/govulncheck" sh integration/check-https.sh
rm "$tools_dir/govulncheck"
rmdir "$tools_dir"
```
