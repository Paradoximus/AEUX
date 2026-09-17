# AEUX — заметки разработки: позиционирование текста Figma → AE

Что исправлено и как установить, описано в [README.md](README.md). Здесь подробности: как AE
раскладывает текст, откуда взялась формула, чем проверяли.

## 1. Почему прошлый фикс работал не у всех (2026-09-17)

В сессии 25.03 правленный `Ae/AEUX/src/host/AEFT/host.jsx` скопировали в установленное
расширение (`C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\AEUX\src\host\AEFT\`).
Правку в репо потом откатили, а в установленном расширении она осталась. Area text там ставился
по верху реальных глифов:

```
position_y = frame.y - frame.height/2 - sourceRectAtTime.top
```

Результат зависел от содержимого строки. Оригинал (у всех остальных) ставит так:

```
position = [frame.x, frame.y] * compMult
```

Figma-фикс `autoBaselineFromTop` подгонялся под правленную формулу, поэтому на оригинале не
работал. 17.09 установленный `host.jsx` вернули к оригиналу. Содержимое `host.jsx` в релизе
AEUX 0.8.2 (ZXP) совпадает с `Ae/AEUX/src/host/AEFT/host.jsx` в репо, отличаются только
окончания строк.

## 2. Как AE (26.2) раскладывает box text — замерено скриптом, 11 шрифтов

- `addBoxText([W,H])` → `boxTextPos = [-W/2, -H/2]`: бокс центрирован на origin слоя.
- **Первая baseline = верх бокса + высота глифа «d»** (yMax контура 'd' × fontSize / UPM).
  Это `BoxFirstBaselineAlignment.ASCENT` (13013), режим по умолчанию. Вертикальное
  выравнивание бокса по умолчанию `TOP`.
- От leading (60/100/150/auto), высоты бокса и текста **не зависит**. Leading двигает только
  вторую и следующие строки.
- Не совпадает ни с capHeight, ни с typoAscender, ни с hhea ascender, поэтому одним
  коэффициентом это не решалось:

| шрифт | AE baseline от верха бокса, size 100 | глиф d | cap | typoAsc | hheaAsc |
|---|---|---|---|---|---|
| ArialMT | 71.599 | 71.582 | 71.631 | 72.803 | 90.527 |
| TimesNewRomanPSMT | 69.499 | 69.434 | 66.211 | 69.336 | 89.111 |
| Georgia | 75.600 | 75.586 | 69.287 | 75.635 | 91.699 |
| SegoeUI | 74.023 | 74.023 | 70.020 | 72.803 | 107.910 |
| Verdana | 75.999 | 75.977 | 72.705 | 76.465 | 100.537 |
| Montserrat-Bold | 74.199 | 74.200 | 70.000 | 96.800 | 96.800 |
| SBSansText-Regular | 75.000 | 75.000 | 70.000 | 80.100 | 98.200 |
| SFProText-Regular | 73.535 | 73.535 | 70.459 | 95.215 | 95.215 |
| Roboto-Condensed | 76.172 | 76.172 | 71.094 | 75.000 | 92.773 |
| mappy-Regular | 84.999 | 85.000 | 85.000 | 100.000 | 100.000 |
| HarmonyOS_Sans_Medium | 76.099 | 76.100 | 70.000 | 105.600 | 92.800 |

Сырые данные: `tools/text-baseline/probe1.txt`.

## 3. Формула на стороне Figma

```
shift        = firstBaselineFromTop - aeAscent + boxPadding/2
frame.x/y    = центр Figma-бокса + shift * локальная ось Y слоя (relativeTransform[0][1], [1][1])
frame.height = layer.height + boxPadding          (boxPadding = lineHeight)
```

- `firstBaselineFromTop` — от верха Figma-бокса до первой baseline. У боксов фиксированной
  высоты учитывается `textAlignVertical`. Переполненный текст при Bottom Figma сдвигает вверх
  (подтверждено замером), при Center, видимо, на половину переполнения (не проверялось).
- `aeAscent` — высота «d» в этом шрифте и кегле.
- `boxPadding` — запас в одну строку снизу, иначе AE прячет последнюю строку. `/2` в сдвиге
  нужен потому, что host.jsx растит бокс от центра в обе стороны.
- Всё меряется в `precomputeTextBaselines()` (`code.js`) на временном клоне узла в корне
  страницы: Clip content его не обрезает, оригинал не трогается. Одна строка 'H' даёт
  baseline и высоту строки, 'd' даёт aeAscent. Для выравнивания Center/Bottom клону ставится
  Auto height, так получается высота контента.
- Line height Auto: `getLineHeight()` раньше возвращал `height/fontSize` (leading ≈ 1–5 px),
  теперь это измеренная высота строки.

## 4. Проверка (2026-09-17, AE 26.2, оригинальный host.jsx, compMult 1)

Фрейм 480×480, SB Sans Display / SB Sans Text Bold, все боксы фиксированного размера.
Δ = AE − Figma, в px:

| слой | случай | Δ верх глифов | Δ baseline |
|---|---|---|---|
| dsgj | Top | 0.00 | 0.00 |
| reyjkke56 | Bold, выключка вправо | 0.00 | 0.00 |
| e56i | по центру | 0.00 | 0.00 |
| zdxh5 | Bottom, текст переполняет бокс | −0.19 | 0.00 |
| szdrtjh | кегль 98, вылезает за нижний край фрейма | 0.00 | 0.00 |
| xh,vn | поворот −27.7° | — | 0.0001 вдоль локальной Y |

Вращённые слои сравнивать по comp-Y нельзя: baseline наклонная, а у центрированного текста
`baselineLocs[0]` не равен левому краю бокса. Проверять проекцией на локальные оси
(`ae_rotated.jsx`).

**Не проверено на реальной отправке:** Auto width, Auto height, Center, line height Auto,
другие шрифты, textCase UPPER, множитель композиции 2×/3×.

### Переносы строк (решили не чинить)

На наложении Figma/AE в 3 слоях из 5 разошлись переносы. В тексте было слово «textgйqtgй»
шире бокса, и приложения рвут его по-разному:
- AE рвёт жадно по символам, ровно по ширине из метрик шрифта (SB Sans Display 33.84:
  «textgйqt» = 140.4 px ≤ 157.8 px бокса → рвёт после t; при боксе 178.8 рвёт после g).
- Figma рвёт после «q» при ширине и 157.8, и 178.8, хотя «textgйqt» помещается. Правило
  не выяснено, через API Figma места переносов не отдаёт.
- Где жадный разрыв совпадает с Figma (слои с «Й»), результат одинаковый.

Возможный риск на будущее, не проверялся: у текста с Auto width бокс в AE ровно равен ширине
текста. Если AE где-то округлит в большую сторону, последнее слово может уехать на новую строку.
Лечится запасом ширины со сдвигом по выключке (left +pad/2, right −pad/2, center 0).

## Инструменты (`tools/text-baseline/`)

- Скрипт в запущенный AE без UI:
  `"C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe" -r <script.jsx>`.
  Результат скрипты пишут в `%TEMP%`.
- `probe1.jsx` — замер box text в AE (создаёт и удаляет комп `__aeux_probe`).
- `fontmetrics.py` — вертикальные метрики шрифтов через fontTools.
- `ae_check.jsx` — для текстовых слоёв активной композиции выводит baseline и верх/низ
  глифов в координатах композиции (через `toComp`, учитывает родителей).
- `ae_rotated.jsx` — трансформы и `baselineLocs` вращённых текстовых слоёв.
- `receiver.js` + `compare.py` — сверка Figma и AE по именам слоёв. Сохранение JSON через
  Shift+клик из Figma desktop не сработал (видимо, Figma блокирует загрузки из iframe плагина), поэтому
  при проверке данные дублировались на локальный приёмник. Отладочный код из плагина убран;
  чтобы включить снова:
  1. в `dist/ui.html` после каждого `convert(msg.data[0])` добавить
     `fetch("http://127.0.0.1:7299/", { method: "POST", body: JSON.stringify(aeuxData) }).catch(() => { });`
  2. в `getText()` добавить `layerData._dbg = { boxTop, inkTop, inkBottom, firstBaselineFromTop, aeAscent, lineHeightPx, textAutoResize, textAlignVertical }`,
     где `boxTop = tempFrame.y - layer.height/2`, а `inkTop` = boxTop + (absoluteRenderBounds.y − absoluteBoundingBox.y);
  3. `node receiver.js`, отправить из Figma, запустить `ae_check.jsx`, затем `python compare.py <aeux_check.txt>`.

## Сборка и файлы

- Figma загружает `dist/code.js` и `dist/ui.html`. Webpack-сборка сломана (`file-type` в
  `ui.ts`), поэтому правки дублируются руками в `src/` и `dist/`. `dist/ui.js` Figma не
  использует, он отстаёт от исходников.
- Серверная часть AE-панели (`amulets`) выполняет `AEUX.<method>(<json>)`, где имя метода
  берётся из запроса без проверки. Теоретически из Figma можно прислать поправочный
  ExtendScript без обновления расширения. Не используется.
- Репозиторий лежит на Яндекс.Диске. Синхронизация однажды создала в `.git/refs` конфликтную
  копию `… (2)`, из-за которой падал `git fetch`. Если fetch снова ругается на «broken name»,
  ищи в `.git` файлы с « (2)».

## Открытые вопросы

- Версии AE у коллег: `boxFirstBaselineAlignment` появился в новых AE, дефолт в старых не
  подтверждён.
- Реальная отправка для Auto width / Auto height / Center / line height Auto / 2×.
