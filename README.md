[<img src="https://google.github.io/AEUX/AEUX_Panels.png" width="50%">](https://google.github.io/AEUX/)

# AEUX — форк с исправлениями Figma → After Effects

> Unofficial fork of [google/AEUX](https://github.com/google/AEUX), which was archived by its owners.
> This fork fixes layer positioning in the Figma → After Effects transfer. Not affiliated with Google or Battle Axe.

[AEUX](https://google.github.io/AEUX/) переносит слои из Figma в After Effects как нативные слои AE.
Автор — [Adam Plouff](http://www.battleaxe.co/). Google заархивировал оригинальный репозиторий,
и исправления в него больше не принимаются. Здесь собраны исправления багов, которые мешали в
работе.

**Все исправления сделаны в Figma-плагине.** AE-расширение остаётся оригинальным AEUX 0.8.2,
переустанавливать его не нужно.

## Что исправлено

| Было | Стало |
|---|---|
| Текст в AE стоял выше, чем в Figma; сдвиг зависел от шрифта | Первая baseline совпадает с Figma до сотых пикселя. Учитываются шрифт и кегль, line height, вертикальное выравнивание в боксе, поворот, выход за край фрейма |
| При line height = Auto строки в AE слипались (leading ≈ 1–5 px) | Leading равен реальной высоте строки в Figma |
| AE прятал последнюю строку area text, нижнюю границу приходилось тянуть руками | У бокса снизу запас в одну строку, текст на месте |
| Трекинг в px переводился неверно (ошибка примерно в 6 раз) | Трекинг совпадает |
| Растеризованные слои (`*` в имени), выходящие за края фрейма, вставали не туда и с неверным масштабом | Позиция и размер совпадают с Figma |

### Известные ограничения

- **Переносы строк.** Если одно слово шире бокса, Figma и AE разрывают его в разных местах.
  Обычный текст с пробелами переносится одинаково.
- **Что проверено замером.** Боксы фиксированного размера с выравниванием Top и Bottom, текст,
  не влезающий в бокс, выход за нижний край фрейма, поворот, SB Sans Display и SB Sans Text Bold.
  Auto width, Auto height, выравнивание Center, line height Auto и множитель композиции 2×/3×
  считаются по той же формуле, но на реальной отправке отдельно не проверялись.
- Проверено в After Effects 2026 (26.2) и Figma desktop. Позиция текста опирается на то, как AE
  по умолчанию ставит первую строку в текстовом боксе (First Baseline: Ascent). В более старых
  версиях AE поведение должно быть таким же, но это не проверялось.
- Правки касаются только связки Figma → AE. Sketch-плагин не менялся.

## Установка

### After Effects — оригинальное расширение

Если AEUX в AE уже стоит, ничего делать не нужно.

1. Скачай [AEUX_0.8.2.zip](https://github.com/google/AEUX/releases/download/v0.8.2/AEUX_0.8.2.zip)
   и распакуй.
2. Установи `Ae/AEUX_0.8.2.zxp` через [ZXP Installer](https://aescripts.com/learn/zxp-installer/).
3. Перезапусти AE. Панель открывается через **Window → Extensions → AEUX**.

### Figma — плагин из этого репозитория

Нужен **Figma desktop**: в браузерной версии плагины из папки не подключаются.

1. Скачай репозиторий: **Code → Download ZIP** и распакуй, или `git clone https://github.com/Paradoximus/AEUX.git`.
   Лучше положить его туда, откуда папку не удалят: Figma читает плагин прямо из неё.
2. В Figma: **Plugins → Development → Import plugin from manifest…** → выбери
   `Figma/AEUX/manifest.json`.
3. Запускай AEUX из раздела **Plugins → Development**. Если у тебя стоит AEUX из Figma Community,
   это другая, неисправленная версия.

**Обновление:** скачай свежий ZIP в ту же папку или сделай `git pull`. Figma перечитывает
плагин при каждом запуске, импортировать заново не нужно.

## Как пользоваться

Как в оригинале: выдели фрейм в Figma, нажми кнопку отправки в плагине, и слои появятся в
активной композиции AE (или в новой, если так выставлено в панели AEUX).
[Документация оригинала](https://google.github.io/AEUX/).

## Для разработчиков

- Figma загружает `Figma/AEUX/dist/code.js` и `Figma/AEUX/dist/ui.html`. Webpack-сборка в этом
  репозитории сломана (`file-type` в `ui.ts`), поэтому правки вносятся руками и в `src/`, и в
  `dist/`.
- Как AE раскладывает текстовый бокс, почему текст раньше уезжал, замеры по шрифтам,
  инструменты проверки: [NOTES.md](NOTES.md) и [tools/text-baseline/](tools/text-baseline/).
- AE-скрипт можно запустить в открытом After Effects без UI:
  `AfterFX.exe -r script.jsx`.

## Лицензия

Apache 2.0, как у оригинала ([LICENSE.md](LICENSE.md)). Оригинальный код — Copyright 2017 Google Inc.
Изменения относительно google/AEUX перечислены выше и описаны в истории коммитов этого форка;
изменённые файлы: `Figma/AEUX/src/aeux.js`, `Figma/AEUX/src/code.js`, `Figma/AEUX/dist/*`.
