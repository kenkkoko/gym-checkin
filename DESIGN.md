# Design

**Mode:** Operate. The visitor completes a task (check in, compare, log numbers). Scanability and familiar patterns come first.

**Visual world (Kai chose to keep this on 12-11, over a running-track and a barbell-plate direction):** Master UI 2.4.0's default world, with one brand override: a warm red (`--color-brand`, oklch 55% .2 27 light / 62% .2 27 dark) for the check-in action, done days and the leader's rank. Everything else uses the library's neutral surfaces and its category colors.

**People are colors.** Each group member gets a category color (blue, amber, green, red, zinc, violet, teal, pink) assigned on joining. The same color is used for their avatar, their punch card and their line in charts, so a friend is recognisable everywhere.

**Type:** system sans with PingFang TC / Noto Sans TC. Numbers use tabular figures. Headings are short nouns; no eyebrow labels.

**Layout:** single column, max 36rem, bottom tab bar (打卡, 排行, 身體, 朋友). Phone first; on wide screens the column stays centred.

**Components used:** tabbar, segmented, dropzone, heatmap (punch card: the last 3 months, one block per month, each column a week, Monday on top), stat, list, alert, badge, field, progress, chart (line), btn, avatar.

**Avoid:** gradient text, colored side borders, emoji icons, decorative hero numbers, more than one brand button per view.

## Leaderboard period switch (12-11)
The period switch drives the punch grid, not only the totals:
- 本週: one row of seven large cells, Monday to Sunday; days still ahead are faded.
- 本月: a small calendar of the current month, one row per week, weekday labels on top.
- 今年: one small block per month from January (or from the group's first check-in this year) to today.
- 全部: one small block per month from the group's first check-in; the year is shown above the first block and above each January.

## Check-in page (12-11, second pass)
- Each person sets their own weekly goal (1 to 7) from a select under 本週; the week count and streak use it.
- A photo is optional. Without one the button reads 不拍照，直接打卡.
- 附上打卡地點 is an unticked checkbox. Ticking it asks the browser for the location (rounded to about 10 m); group mates can see it. It opens in Google Maps by link, no embedded map, so no API key is needed.
- Recent check-ins are a list with a photo thumbnail (or a camera placeholder), the note, and a 地點 button when there is a location.

## Muse 風格改版（12/11）

Kai 要求參考 Meta 的 Muse App，並指定：不要任何 emoji，強調色用 Nike 那種偏黃的螢光綠。

- 頁面：淺灰底（--color-surface-base），每個區塊放在 Master UI 的 `sheet` 裡，--radius-surface 1.5rem，底部有一層淡淡的螢光綠光暈。
- 圓角：corner-shape 改成 round、corner-scale 1，按鈕的 --radius-button 都是 999px，segmented 也是膠囊。
- 強調色：--color-volt oklch(93.5% .22 121)，只當底色用，上面的字是近黑（--color-brand-ink）。要在白底上當格子顏色時用 --color-volt-mark（較深）。螢光綠不拿來當淺底上的文字，文字用 --color-brand-text（橄欖綠）。
- 打卡頁：本週進度改成 gauge-sm，目標選擇放在旁邊；「附上打卡地點」改成 switch；打卡按鈕是滿寬的 btn-brand btn-lg。
- 排行：每個人一張 sheet；自己的格子是螢光綠，朋友維持各自的類別色；格子圓角用 --corner-scale 1.45 放大。
- 底部導覽列：tabbar-floating，浮在畫面上。
- 不使用 Meta 的吉祥物、標誌和名字。

## 照方向圖對齊（12/11 晚）

- 只換強調色：其餘照 Muse 方向圖（/home/user/gym-muse-direction）。
- 按鈕一律純色，沒有漸層、沒有光暈。自己接手 ui/button.css：一般按鈕是灰色膠囊（surface-chip），btn-brand 是螢光黃綠純色，按下只變暗一點。新增 btn-float（上方列的白色圓鈕）。
- 自己接手 ui/tabbar.css：整條膠囊浮在底部，目前頁是 3.5rem 寬的螢光黃綠膠囊，圖示和字都在裡面。
- 上方列：左邊重新整理、中間頁名小膠囊、右邊名字縮寫（點了去朋友）。
- 打卡頁：標題是日期；照片區是灰底加螢光方塊圖示；「一句話」標籤在框內；「不拍照 / 打卡」左右並排；本週是小圓環加「還差 N 次，目標每週 N 次 ›」；週格不放勾勾。
- 排行頁：標題「本月誰去最多次」，期間切換整條拉滿，日期範圍放到最下面的說明。
- 身體頁圖表：體重 lime、骨骼肌 teal、體脂 amber。試玩提示改成中性色。
