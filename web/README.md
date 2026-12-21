# Разработка Wave2D

Для занятия подойдёт [готовая сборка](../README.md#локальная-сборка-без-docker). Ниже описан режим разработки с горячим обновлением React. Все команды начинаются в корне репозитория.

## Запуск

В первом терминале установите зависимости, обновите каталог и запустите Vite.

```sh
npm --prefix web ci
npm --prefix web run prebuild
npm --prefix web run dev
```

Во втором запустите Go API с отдельным хранилищем для разработки вне папки сайта. Если раньше вы использовали `web/.wave2d`, скопируйте данные в новый пустой каталог при остановленном сервере.

```sh
WAVE2D_MOCK_ITMO=1 WAVE2D_SLIDES_DIR="$HOME/.wave2d/development" \
  CLASSROOM_CATALOG="$PWD/web/private/classroom-catalog.json" go -C api run .
```

Откройте локальный адрес Vite. Для входа в редактор добавьте `#author`. [Прокси Vite](vite.config.ts) сохраняет исходный Host и отправляет `/api/classroom`, `/api/slides` и `/api/study` на `127.0.0.1:4318`. При смене порта API измените `PORT` для Go и `CLASSROOM_PROXY_TARGET` для Vite. Перезапустите Go после изменения каталога.

## Где менять код

| Задача | Точки входа |
| --- | --- |
| Курсы, навигация, роли | [Platform](src/platform/Platform.tsx), [CoursePages](src/platform/CoursePages.tsx), [host](src/platform/host.ts), [HostTools](src/platform/HostTools.tsx) |
| Редактор, форматы и версии | [Editor](src/platform/slides/Editor.tsx), [deck](src/platform/slides/deck.ts), [useDraft](src/platform/slides/useDraft.ts), [backup](src/platform/slides/backup.ts), [API](../api/slides.go) |
| Показ и проверка тестов | [Show](src/platform/slides/Show.tsx), [attempt](src/platform/slides/attempt.tsx), [presentation](../api/presentation.go), [practice](../api/practice.go) |
| Голосования и отчёты | [Classroom](src/platform/Classroom.tsx), [roomResults](src/platform/roomResults.ts), [сохранение комнат](../api/room_store.go), [выгрузка](../api/room_results.go) |
| Графики и опыты | [models](src/platform/models.ts), [ExperimentPanel](src/platform/ExperimentPanel.tsx), [workshops](src/platform/workshops.ts), [WorkshopScene](src/platform/WorkshopScene.tsx) |
| Волновой пакет | [QuantumLab](src/platform/QuantumLab.tsx), [численный расчёт](src/platform/quantum.worker.ts), [QuantumSurface](src/platform/QuantumSurface.tsx), [сравнение с Python](../sandbox/compare_web.py) |
| Файлы опытов и локальная история | [storage](src/platform/storage.ts), [quantumFiles](src/platform/quantumFiles.ts), [workshopData](src/platform/workshopData.ts) |

Обычный интерфейс и текст слайдов реализованы на React. Анимированные сцены используют в том числе PixiJS и GSAP. Перед правкой формул сверьтесь с [контрольными расчётами](../PHYSICS.md) и [источниками](../docs/SOURCES.md).

## Сборка и тесты

```sh
npm --prefix web run build
npm --prefix web test
go -C api vet ./...
go -C api test -race ./...
(cd web && npx playwright install chromium && npm run test:e2e)
```

Сборка запускает [экспорт](scripts/export-course.ts), проверку TypeScript, Vite и [проверку содержимого dist](scripts/check-public.ts). После изменения встроенных материалов проверьте разницу в `web/public/course-manifest.json`, `web/src/platform/quizIndex.json` и `web/private/classroom-catalog.json`. Обновляйте эти файлы через сборку. В браузер отдаётся только `web/dist`. Каталог с ответами читает Go. Исходники примеров доступны читателям репозитория.

[Браузерные тесты](playwright.config.ts) запускают временные серверы на портах 14173, 14418 и 14419. [Проверки готовой установки](playwright.classroom.config.ts) требуют отдельного тестового экземпляра с записью. Они публикуют лекции, меняют программы курсов и создают комнаты. См. [как повторить проверки](../QA.md#как-повторить).

## Что сохраняется в опытах

Графики и состояния хранятся в текущем браузере. Для переноса используйте JSON. При открытии аналитического опыта кривая пересчитывается по параметрам. Двумерная модель сохраняет действительную и мнимую части ψ, потенциал, время и начальные параметры. Восстановление продолжает расчёт. Изменение начальных параметров или потенциала начинает новый опыт.

CSV аналитической модели содержит обе координаты и параметры с единицами. Двумерный CSV выгружает поле плотности и потенциала для каждого узла сетки. Ссылка на установку задаёт начальные настройки. Для сохранения текущего состояния используйте файл.
