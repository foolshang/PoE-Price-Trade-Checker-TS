# PoE Price & Trade Checker (TypeScript) — CLAUDE.md

โปรเจกต์นี้ = เขียนใหม่ด้วย TypeScript + Electron โดยแปลงจากของเดิม (Python)
`D:\Projects\PoE_Price-Trade_Checker` ทีละไฟล์ ใช้โค้ด + เทสต์เดิมเป็นต้นแบบ (ไม่ใช่เริ่มจากศูนย์)

อ่านก่อนเริ่มทุก session: ไฟล์นี้ + `history.md` + `docs/PLAN.md` (แผนเฟสและสถานะ) + `docs/CONVERSION.md`
(ตารางแปลงไฟล์) ตอบ Winai เป็นภาษาไทย / code, comment, commit message, เอกสารใน `docs/` เป็นภาษาอังกฤษ
(ไฟล์นี้เป็นข้อยกเว้น: ไทยตามที่ Winai สั่ง)

## ขอบเขต

- ของเดิม (Python) ใช้งานต่อจนของใหม่ครบ — ของเดิมแก้แค่บั๊ก ไม่เพิ่มฟีเจอร์ ฟีเจอร์ใหม่ (เช่น regex)
  ทำที่นี่
- **ห้ามแก้ไฟล์ใดๆ ใน `D:\Projects\PoE_Price-Trade_Checker` และ repo `foolshang/PoE-Price-Trade-Checker`
  / `foolshang/PoE-Filter-Generator`** จนกว่า Winai สั่งเป็นรายครั้ง (อ่านอย่างเดียว; รัน Python เดิมเพื่อสร้าง
  golden ได้ แต่ห้ามเขียนอะไรลงโฟลเดอร์นั้น)
- 3 ตัวใช้ core ชุดเดียวกัน: `apps/checker` (Electron: F5 trade + หน้าตั้ง filter),
  `apps/filtergen` (Electron: Filter Generator แยกสำหรับคนทั่วไป), `apps/web` (GitHub Pages, ใช้ core TS ตรงๆ
  ไม่ใช้ Pyodide)
- **F4 ไม่มีในโปรแกรมใหม่:** โหมดราคา (OCR) อยู่ใน repo เดิม ไม่ได้แปลงมา และ F4 skill reference (เคยแปลงมา) ถูกถอดออกแล้ว
  (2026-11-26) เพราะ hub ซึ่งเป็นแหล่งข้อมูลเดียวของมันถูกยุติ — ห้ามเพิ่ม hotkey F4 กลับโดยไม่ได้รับคำสั่ง
- Title bar (ตั้งแต่ v1.0.0-rc.13 ไม่มีคำว่า "(TypeScript)" แล้ว — ตัดออกจากทุกชื่อที่ผู้ใช้เห็น): Checker = `PoE Price & Trade Checker vX.Y.Z`,
  Filter Generator = `PoE1 & PoE2 Filter Generator vX.Y.Z` (ชื่อภายในยังมี TS: appId, โฟลเดอร์ติดตั้ง `PoE-*-TS`, โฟลเดอร์ config
  `PoePriceTradeTS`/`PoeFilterGenTS`, ชื่อ exe) — `tools/swap-exe.ps1` เทียบ title แบบนี้อยู่แล้ว

## ข้อมูลภายนอก (ใช้ต่อแบบเดิม ไม่เปลี่ยน)

- **poe-data-hub ถูกยุติแล้ว** (Winai ตัดสิน 2026-11-26) หน้า filter (Whitelist) ไม่อ่าน hub เลย: รายชื่อไอเท็ม/หมวด/tier มาจาก
  NeverSink อย่างเดียว (`filterWhitelist.NEVERSINK_ONLY`) ชื่อที่เขียนลง `BaseType` ต้องมาจากไฟล์ NeverSink ที่เกมโหลดได้จริงเท่านั้น
  ห้ามเขียนชื่อจาก GGG ตรงๆ (บทเรียน `Curio of Absorption Primordial Fragment`) ที่ยังอ่าน hub อยู่: F5 เท่านั้น — ป้ายราคา/tier ของ mod
  (`meta/latest.json`) และตารางจับคู่ข้อความ mod (`aliases/latest.json`, มี snapshot ที่ bundle มาเป็นตัวสำรอง) ห้ามยิง poe.ninja / poe2scout ตรง
- ลีกของ Checker/F5: GGG `trade(2)/data/leagues` (cache บนดิสก์) ลีกหลัก = challenge league แรกในรายชื่อของ GGG (ไม่ใช่ Standard / Hardcore /
  Ruthless) HC ดูจากคำนำหน้า `HC ` / `Hardcore ` ไม่มีรายการ+ไม่มี cache = ตั้งลีกไม่ได้ (F5 ไม่เปิด trade) ห้ามใช้ชื่อลีกสำรองในโค้ด
- NeverSink base filter: GitHub (tag/raw) + cache — เหมือน `neversink_source.py`
- ชื่อไอเท็มจริง: GGG `trade(2)/data/items` — ใช้เฉพาะ **ชื่อฐาน** (ฟิลด์ `type` ของกลุ่มที่เป็นไอเท็ม: `tradeNames.baseNamesFromPayload`) ห้ามใช้ `name` (ชื่อ unique) / `text` (ชื่อแสดงผล, "unique + ฐาน", `(Legacy)`) เป็น BaseType: เกมไม่โหลดไฟล์ (Winai ทดสอบในเกม 2026-11-28) ช่องพิมพ์เอง = ส่วนของชื่อฐาน (≥3 ตัวอักษร, contains, เขียนตามที่พิมพ์) ช่อง gem = ชื่อเต็ม ไม่รับชื่อ unique/ข้อความแสดงผล; stat id: `trade(2)/data/stats` + snapshot `trade_names_*.json`
- `mod_meta.json` (tier/money badge, build จาก RePoE ด้วย `tools/build_mod_meta.py` ของเดิม) ไม่เกี่ยวกับ hub
- F5 ไม่ใช้ข้อมูลราคาเลย (สร้าง trade URL จาก `ParsedItem` + stat id)

## กฎการทำงาน (ยกจากของเดิม + ที่ Winai สั่ง)

1. **เทสเองก่อนส่งทุกครั้ง** (vitest + parity + Playwright/รัน exe จริงเท่าที่ทำได้) แล้วรายงานแยกสองหัวข้อเสมอ:
   **"เทสแล้วผ่าน"** (ระบุว่าเทสอะไร กี่ตัว ผลจริง) กับ **"ต้องให้ Winai เทส"** (เช่น ในเกมจริง hotkey ทับเกม
   fullscreen, เสียงใน filter, ไฟล์ filter ในโฟลเดอร์เกม) ห้ามอ้างว่าผ่านถ้าไม่ได้รันจริง
2. **ห้าม commit / push / tag ก่อน Winai ยืนยัน** ลำดับ: แก้ → เทส → build exe → Winai เทสในเกมกับ exe →
   ค่อย commit/push → **tag เฉพาะเมื่อ Winai สั่ง** (tag = CI ปล่อย release จริง) ขั้นตอนใน plan ไม่ override กฎนี้
   (ข้อยกเว้นเดียว: รอบ "เฟส 0" ที่ Winai ให้ commit โครงเริ่มต้นได้ ห้าม tag)
3. **หลังทุก build (กฎถาวร ไม่ต้องรอ Winai):** ปิด exe ตัวเก่าที่รันอยู่ (checker และ filtergen) → แทนที่ใน
   `dist/` → เปิดตัวใหม่ → ยืนยันจาก title bar / startup log ว่าเป็นเวอร์ชันใหม่ ห้ามทิ้ง build ไว้โฟลเดอร์ข้าง
   (`dist_new/`) เพราะ exe เก่าล็อก `dist/` ก่อนให้ Winai เทส `tasklist` เช็ค process เก่าค้าง (single-instance lock
   ทำให้เทสโค้ดเก่าโดยไม่รู้ตัวได้ง่าย)
4. **bump version ทุก build** (แหล่งเดียว: root `package.json` → ฝังใน core/apps) CI ปฏิเสธ tag ที่ไม่ตรง version
5. **Debug อาการที่ Winai รายงาน:** ยืนยันก่อนว่ารันโค้ดปัจจุบันบนดิสก์ (เทียบ version + build timestamp ใน
   title bar / log กับซอร์ส) ก่อนตั้งสมมติฐานเรื่องตรรกะ โปรเจกต์นี้ต้องพิมพ์ version + build timestamp ลง log
   ตอนเริ่มเสมอ (ไม่ขึ้นกับระดับ log)
6. **Parity กับของเดิม:** ฟังก์ชันที่แปลงจาก Python ต้องให้ผลตรงของเดิมทุก byte บน input เดียวกัน (filter ทั้งไฟล์,
   settings หลังแก้, ข้อความที่แสดง) golden มาจากการรัน Python เดิม ห้ามแก้ golden ให้เทสผ่าน — ถ้าต่างต้องแก้
   โค้ด TS หรือบันทึกความต่างเป็นเจตนาใน `docs/` + `history.md` และให้ Winai ตัดสิน
6b. **บั๊กของเดิมห้ามลอกมา** ทำแบบที่ถูกต้องแล้วรายงาน (เช่น CR ซ้อนก่อน CRLF → เขียน CRLF ให้ถูก) บันทึกความต่างจาก golden เป็น
   เจตนาใน `docs/` + `history.md` (golden ของเดิมไม่แก้ ใช้ allowlist ความต่างที่ระบุเหตุผล)
6c. **Dead code ห้ามแปลงมา ลบทิ้ง** (โค้ดที่ไม่ถูกเรียก / ไม่มีผลกับโปรแกรม) แล้วรายงานรายการที่ลบ; dead code ใน
   ของเดิม (Python) ไม่ต้องลบ ห้ามแตะ ข้อมูลที่บันทึกลง config/ไฟล์ (เช่น key `wl_block_tier_*`) ไม่ใช่ dead code ถ้า
   ยังถูกเขียนออก
7. **อัปเดต `docs/PLAN.md` (ตารางสถานะ) และ `history.md` ทุกครั้งที่จบงานหนึ่งก้อน** — entry ใหม่ไว้บนสุดของ
   `history.md` (วันที่ — สรุป — ไฟล์ที่แตะ — สถานะ/ปัญหาค้าง)
8. ไฟล์ local-only (`dist/`, `dist_new/`, `release-out/`, `.parity-cache/`, `node_modules/`) อยู่ใน `.gitignore`
   ไม่ commit

## คำสั่งหลัก

- `npm test` (vitest ทั้งหมด ~2 นาที ไม่ต้องใช้ Python) · `npm run typecheck` · `npm run lint`
- `npm run parity:check` รัน Python เดิมใหม่เทียบกับ golden ที่ commit ไว้ (ต้องมี Python + ของเดิม; ~3 นาที) —
  Winai แจ้งว่าของเดิมแก้บั๊ก → รัน `npm run parity:regen` แล้วดู diff ของ golden ก่อนแก้ TS ให้ตรง
- เว็บ: `npm run web:local` (build + เสิร์ฟที่ http://127.0.0.1:4173/ พร้อม proxy hub เพราะ hub ยอมแค่ origin ของ Pages) ·
  `npm run web:dev` (5173) · `npm run web:build` · `npm run test:e2e` · `npm run test:ui` · `npm run names:refresh`
- Checker: `npm run checker:build` · `checker:pack` · `checker:swap` · `test:checker` (ใช้คีย์บอร์ดจริงชั่วคราว: หน้าต่างทดสอบขึ้นหน้าสุด กด F4/F5)
  · `node tests/checker/live.mjs [exe]` (hub + GGG จริง)
- `node tools/unused-exports.mjs` หา export ที่ไม่มีใครใช้ (ตัวตั้งต้นของกฎ 6c)
- Desktop (Filter Generator): `npm run desktop:build` · `desktop:pack` (→ `dist/PoE-Filter-Generator-TS-Setup-<version>.exe` ตัวติดตั้ง
  one-click ต่อผู้ใช้) · `desktop:swap` (ปิดตัวเก่า → build → ติดตั้งเงียบทับ → เปิดตัวที่ติดตั้ง → เช็ค title bar + path ตามกฎข้อ 3) · `test:desktop` · `desktop:setup` (ครั้งแรกหลัง npm install: ดาวน์โหลด Electron)
  · `powershell -File tools/measure-exe.ps1 -Exe <exe>` วัดเวลาเปิด/RAM
- รายละเอียดระบบ parity และสถานะการแปลง: `docs/PHASE1.md` · เฟส 2 (เว็บ): `docs/PHASE2.md`

## ความเข้ากันได้กับของเดิม (ต้องรักษา)

- config ของใหม่อยู่ที่ `%LOCALAPPDATA%\PoePriceTradeTS` (แยกจากของเดิม) นำเข้าจาก `%LOCALAPPDATA%\PoePriceTrade\config.json`
  เดิมครั้งเดียว (กติกา merge เดิม: เฉพาะ key ที่รู้จัก, `utf-8-sig`, dict-default merge key-by-key) **ห้ามเขียนไฟล์ในโฟลเดอร์
  ของเดิม** (ของเดิมทิ้ง key ที่ไม่รู้จักตอนบันทึก)
- เปิดไฟล์ `.filter` ที่ของเดิมสร้างและมีค่าฝัง (`# poe-checker-config:`) กลับมาแก้ได้ + อ่าน v1/v2 เก่า
  (`wl_import`)
- ไฟล์เสียง/โฟลเดอร์เกม (`Documents\My Games\Path of Exile[ 2]`) ใช้ต่อ — กติกา copy เสียงเดิม (ชื่อเดิม,
  `#`/`;` → `_`, ห้ามเขียนทับเงียบๆ)
- license = MIT (Copyright (c) 2026 foolshang) · branch = `master` · เวอร์ชัน `v1.0.0-beta.N` → `v1.0.0`
- `session.dpapi` (POESESSID) ไม่ใช้ในของใหม่ (ของเดิมก็ไม่ใช้แล้ว)

## สไตล์คำสั่ง shell

- ห้ามต่อ `cd` กับ redirect ในคำสั่งเดียว ใช้ `git -C <path>` แทน `cd <path> && git ...` และเลี่ยง `2>/dev/null`
  คู่กับ `cd`
- Windows + Git Bash/PowerShell: path ของ Winai มีช่องว่างน้อย แต่ quote เสมอ
