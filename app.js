"use strict";


/* ==============================
   상태값
============================== */

let allWords = [];
let currentWords = [];
let currentIndex = 0;

/* ==============================
   상태값 자동학습
============================== */

let autoLearning = false;
let autoLearningSeconds = 3;
let autoLearningTimer = null;
let autoLearningPhase = "question";

const MIN_AUTO_SECONDS = 1;
const MAX_AUTO_SECONDS = 10;


/*
    currentMode 값

    week:
    일반 주차 학습

    all-favorites:
    메인 화면에서 들어온 전체 즐겨찾기

    week-favorites:
    특정 주차에서 들어온 해당 주차 즐겨찾기
*/
let currentMode = "week";

/*
    현재 선택한 주차를 기억한다.
    주차 안에서 즐겨찾기를 눌렀을 때 사용한다.
*/
let selectedWeek = "";

const FAVORITES_KEY = "japanese-wordbook-favorites-v1";
const STUDY_OPTIONS_KEY = "japanese-wordbook-study-options-v1";

function loadStudyOptions() {
    try {
        const value = JSON.parse(localStorage.getItem(STUDY_OPTIONS_KEY));
        return {
            hideMeaning: value?.hideMeaning !== false,
            hideReading: value?.hideReading !== false
        };
    } catch {
        return { hideMeaning: true, hideReading: true };
    }
}

let studyOptions = loadStudyOptions();


/* ==============================
   HTML 요소
============================== */

const weekScreen =
    document.getElementById("week-screen");

const studyScreen =
    document.getElementById("study-screen");

const weekList =
    document.getElementById("week-list");

const weekTitle =
    document.getElementById("week-title");

const currentNumber =
    document.getElementById("current-number");

const totalNumber =
    document.getElementById("total-number");

const cardContent =
    document.getElementById("card-content");

const kanji =
    document.getElementById("kanji");

const hiragana =
    document.getElementById("hiragana");

const meaning =
    document.getElementById("meaning");

const answerArea =
    document.getElementById("answer-area");

const backButton =
    document.getElementById("back-button");

const previousButton =
    document.getElementById("previous-button");

const nextButton =
    document.getElementById("next-button");

const shuffleButton =
    document.getElementById("shuffle-button");

const favoriteButton =
    document.getElementById("favorite-button");

const favoriteListButton =
    document.getElementById("favorite-list-button");

const mainFavoriteButton =
    document.getElementById("main-favorite-button");

const naverDictionaryButton =
    document.getElementById("naver-dictionary-button");

const autoMinusButton =
    document.getElementById("auto-minus-button");

const autoLearningButton =
    document.getElementById("auto-learning-button");

const autoPlusButton =document.getElementById("auto-plus-button");
/* ==============================
   단어 데이터 불러오기
============================== */

async function loadWords() {
    try {
        const response = await fetch(
            `words.json?version=${Date.now()}`,
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `단어 데이터 조회 실패: ${response.status}`
            );
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(
                "words.json의 데이터 형식이 올바르지 않습니다."
            );
        }

        allWords = data.filter(isValidWord);

        let schedule = { dates: [], holidays: [] };
        try {
            const result = await fetch("schedule.json", { cache: "no-store" });
            if (!result.ok) throw Error("시험 일정 조회 실패");
            const data = await result.json();
            if (!Array.isArray(data.dates) || !Array.isArray(data.holidays) ||
                ![...data.dates, ...data.holidays].every(date => parseExamDate(date)?.iso === date)) {
                throw Error("시험 일정 날짜 형식 오류");
            }
            schedule = data;
        } catch (error) {
            console.warn(error);
            renderWeekList(schedule);
            weekList.prepend("일정을 불러오지 못해 등록된 단어만 표시합니다.");
            return;
        }
        renderWeekList(schedule);

    } catch (error) {
        console.error(error);

        weekList.innerHTML = `
            <div class="error-message">
                단어 데이터를 불러오지 못했습니다.<br>
                잠시 후 새로고침해 주세요.
            </div>
        `;
    }
}


function isValidWord(item) {
    return (
        item &&
        typeof item === "object" &&
        String(item.week || "").trim() !== "" &&
        String(item.kanji || "").trim() !== "" &&
        String(item.hiragana || "").trim() !== "" &&
        String(item.meaning || "").trim() !== ""
    );
}


/* ==============================
   주차 목록
============================== */

function parseExamDate(value) {
    if (typeof value !== "string") return null;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/) ||
        value.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?:\s*\(([월화수목금토일])\))?$/);
    if (!match) return null;

    const [, year, month, day, weekday] = match;
    const iso = [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-");
    const date = new Date(iso + "T00:00:00Z");
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== iso) return null;

    const offset = (date.getUTCDay() + 6) % 7;
    const name = "월화수목금토일"[offset];
    if (weekday && name !== weekday) return null;
    return {
        iso, month: year + "년 " + Number(month) + "월",
        label: Number(day) + "일(" + name + ")",
        monday: +date - offset * 86400000
    };
}

function sameWeek(a, b) {
    const date = parseExamDate(a);
    return a === b || Boolean(date && date.iso === parseExamDate(b)?.iso);
}

function examMonths(schedule, groups) {
    const holidays = new Set(schedule.holidays);
    const entries = new Map();
    for (const iso of schedule.dates) {
        if (!holidays.has(iso)) entries.set(iso, parseExamDate(iso));
    }
    const legacy = [];
    for (const [key, count] of groups) {
        const date = parseExamDate(key);
        if (!date || holidays.has(date.iso)) {
            legacy.push({ label: key, key, count });
            continue;
        }
        const entry = entries.get(date.iso) || date;
        entry.key = key;
        entry.count = (entry.count || 0) + count;
        entries.set(date.iso, entry);
    }

    const months = new Map();
    for (const iso of [...entries.keys()].sort()) {
        const entry = entries.get(iso);
        if (!months.has(entry.month)) months.set(entry.month, []);
        const rows = months.get(entry.month);
        const previous = rows.at(-1);
        entry.week = previous?.monday === entry.monday ? previous.week : (previous?.week || 0) + 1;
        rows.push(entry);
    }
    const result = [...months].reverse();
    if (legacy.length) result.push(["기타 단어장", legacy]);
    return result;
}


/* 시험일별 엑셀 다운로드: 서버나 추가 라이브러리 없이 XLSX 작성 */
function xlsxXml(value) {
    return String(value ?? "")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
        })[character]);
}

function xlsxZip(files) {
    const encoder = new TextEncoder();
    const table = Uint32Array.from({ length: 256 }, (_, value) => {
        for (let bit = 0; bit < 8; bit++) {
            value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
        }
        return value >>> 0;
    });
    const crc32 = data => {
        let crc = 0xFFFFFFFF;
        for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
        return (crc ^ 0xFFFFFFFF) >>> 0;
    };
    const locals = [], directories = [];
    let offset = 0, directorySize = 0;
    for (const [path, content] of Object.entries(files)) {
        const name = encoder.encode(path);
        const data = encoder.encode(content);
        const crc = crc32(data);
        const local = new Uint8Array(30 + name.length);
        const l = new DataView(local.buffer);
        l.setUint32(0, 0x04034B50, true);
        l.setUint16(4, 20, true);
        l.setUint16(6, 0x0800, true);
        l.setUint16(12, 0x21, true);
        l.setUint32(14, crc, true);
        l.setUint32(18, data.length, true);
        l.setUint32(22, data.length, true);
        l.setUint16(26, name.length, true);
        local.set(name, 30);
        locals.push(local, data);

        const directory = new Uint8Array(46 + name.length);
        const d = new DataView(directory.buffer);
        d.setUint32(0, 0x02014B50, true);
        d.setUint16(4, 20, true);
        d.setUint16(6, 20, true);
        d.setUint16(8, 0x0800, true);
        d.setUint16(14, 0x21, true);
        d.setUint32(16, crc, true);
        d.setUint32(20, data.length, true);
        d.setUint32(24, data.length, true);
        d.setUint16(28, name.length, true);
        d.setUint32(42, offset, true);
        directory.set(name, 46);
        directories.push(directory);
        offset += local.length + data.length;
        directorySize += directory.length;
    }
    const end = new Uint8Array(22);
    const e = new DataView(end.buffer);
    e.setUint32(0, 0x06054B50, true);
    e.setUint16(8, directories.length, true);
    e.setUint16(10, directories.length, true);
    e.setUint32(12, directorySize, true);
    e.setUint32(16, offset, true);
    return new Blob([...locals, ...directories, end], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
}

function makeWeekXlsx(words, date) {
    const header = ["순번", "한자", "히라가나", "한국어"];
    const cell = (value, index, row, heading = false) => {
        const ref = String.fromCharCode(65 + index) + row;
        const style = heading ? 1 : index === 0 ? 3 : index === 1 || index === 2 ? 2 : 4;
        return !heading && index === 0
            ? '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>'
            : '<c r="' + ref + '" s="' + style + '"' +
              ' t="inlineStr"><is><t xml:space="preserve">' + xlsxXml(value) + '</t></is></c>';
    };
    const row = (values, number, heading = false) =>
        '<row r="' + number + '" ht="21" customHeight="1">' +
        values.map((value, i) => cell(value, i, number, heading)).join("") + '</row>';
    const body = row(header, 1, true) + words.map((word, i) =>
        row([i + 1, word.kanji, word.hiragana, word.meaning], i + 2)).join("");
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const sheetName = parseExamDate(date)?.iso || "단어장";
    const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
    return xlsxZip({
        "[Content_Types].xml": xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        "_rels/.rels": xml + '<Relationships xmlns="' + pkg + '"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": xml + '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets><sheet name="' + xlsxXml(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": xml + '<Relationships xmlns="' + pkg + '">' +
            '<Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>',
        "xl/styles.xml": xml + '<styleSheet xmlns="' + ns + '">' +
            '<fonts count="3"><font><sz val="12"/><name val="맑은 고딕"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="12"/><name val="맑은 고딕"/></font><font><sz val="12"/><name val="Meiryo UI"/></font></fonts>' +
            '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF20559A"/><bgColor indexed="64"/></patternFill></fill></fills>' +
            '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders>' +
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
            '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/></cellXfs>' +
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        "xl/worksheets/sheet1.xml": xml + '<worksheet xmlns="' + ns + '"><dimension ref="A1:D' + (words.length + 1) + '"/>' +
            '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>' +
            '<sheetFormatPr defaultRowHeight="21"/><cols><col min="1" max="1" width="9" customWidth="1"/><col min="2" max="2" width="24" customWidth="1"/><col min="3" max="3" width="24" customWidth="1"/><col min="4" max="4" width="46" customWidth="1"/></cols><sheetData>' +
            body + '</sheetData></worksheet>'
    });
}

function downloadWeekXlsx(weekName) {
    const words = allWords.filter(item => sameWeek(String(item.week).trim(), weekName));
    if (!words.length) return;
    const date = parseExamDate(weekName)?.iso || "단어장";
    const url = URL.createObjectURL(makeWeekXlsx(words, weekName));
    const link = document.createElement("a");
    link.href = url;
    link.download = "고쿠사이_" + date + ".xlsx";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}


function renderWeekList(schedule) {
    const groups = new Map();
    for (const item of allWords) {
        const key = String(item.week).trim();
        groups.set(key, (groups.get(key) || 0) + 1);
    }
    weekList.replaceChildren();
    for (const [month, entries] of examMonths(schedule, groups)) {
        const section = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = month;
        const count = document.createElement("span");
        count.textContent = entries.length + "건";
        summary.append(count);
        section.append(summary);

        for (const entry of entries) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "week-item";
            const title = document.createElement("span");
            title.textContent = (entry.week ? entry.week + "주차 " : "") + entry.label;
            const status = document.createElement("span");
            status.className = "week-item-count";
            status.textContent = entry.count ? "단어 " + entry.count + "개" : "등록 예정";
            button.append(title, status);
            const row = document.createElement("div");
            row.className = "week-row";
            row.append(button);
            section.append(row);
            if (entry.count) {
                button.addEventListener("click", () => openWeek(entry.key));
                const download = document.createElement("button");
                download.type = "button";
                download.className = "week-download";
                download.textContent = "엑셀다운";
                download.setAttribute("aria-label", title.textContent + " 엑셀다운");
                download.addEventListener("click", () => downloadWeekXlsx(entry.key));
                row.append(download);
            } else {
                const note = document.createElement("div");
                note.className = "exam-note";
                note.id = "note-" + entry.iso;
                note.hidden = true;
                note.textContent = "아직 등록된 단어가 없습니다.";
                button.setAttribute("aria-controls", note.id);
                button.setAttribute("aria-expanded", "false");
                button.addEventListener("click", () => {
                    note.hidden = !note.hidden;
                    button.setAttribute("aria-expanded", String(!note.hidden));
                });
                section.append(note);
            }
        }
        weekList.append(section);
    }
    if (!weekList.childElementCount) weekList.textContent = "등록된 시험일이 없습니다.";
}


/* ==============================
   일반 주차 학습
============================== */

function openWeek(weekName) {
    stopAutoLearning();
    currentMode = "week";
    selectedWeek = weekName;

    currentWords = allWords.filter(
        (item) =>
            sameWeek(String(item.week).trim(), weekName)
    );

    currentIndex = 0;

    weekTitle.textContent = weekName;

    showStudyScreen();
    showCurrentWord();
}


/* ==============================
   즐겨찾기 저장·조회
============================== */

function getWordId(item) {
    return [
        String(item.week || "").trim(),
        String(item.kanji || "").trim(),
        String(item.hiragana || "").trim(),
        String(item.meaning || "").trim()
    ].join("||");
}


function getFavorites() {
    try {
        const saved =
            localStorage.getItem(FAVORITES_KEY);

        if (!saved) {
            return [];
        }

        const parsed = JSON.parse(saved);

        return Array.isArray(parsed)
            ? parsed
            : [];

    } catch (error) {
        console.error(
            "즐겨찾기를 불러오지 못했습니다.",
            error
        );

        return [];
    }
}


function saveFavorites(favorites) {
    try {
        localStorage.setItem(
            FAVORITES_KEY,
            JSON.stringify(favorites)
        );

    } catch (error) {
        console.error(
            "즐겨찾기를 저장하지 못했습니다.",
            error
        );
    }
}


function isFavorite(item) {
    const favorites = getFavorites();
    const wordId = getWordId(item);

    return favorites.includes(wordId);
}


/* ==============================
   즐겨찾기 추가·해제
============================== */

function toggleFavorite() {
    if (currentWords.length === 0) {
        return;
    }

    const item = currentWords[currentIndex];
    const wordId = getWordId(item);

    let favorites = getFavorites();

    if (favorites.includes(wordId)) {
        favorites = favorites.filter(
            (savedId) => savedId !== wordId
        );
    } else {
        favorites.push(wordId);
    }

    saveFavorites(favorites);

    /*
        즐겨찾기 전용 화면에서 별을 해제했다면
        현재 즐겨찾기 목록을 다시 만든다.
    */
    if (
        currentMode === "all-favorites" ||
        currentMode === "week-favorites"
    ) {
        refreshCurrentFavorites();

        if (currentWords.length === 0) {
            showEmptyFavorites();
            return;
        }

        if (currentIndex >= currentWords.length) {
            currentIndex =
                currentWords.length - 1;
        }

        showCurrentWord();
        return;
    }

    updateFavoriteButton();
}


function updateFavoriteButton() {
    if (currentWords.length === 0) {
        favoriteButton.classList.add("hidden");
        return;
    }

    favoriteButton.classList.remove("hidden");

    const item = currentWords[currentIndex];
    const favorite = isFavorite(item);

    favoriteButton.textContent =
        favorite ? "★" : "☆";

    favoriteButton.classList.toggle(
        "active",
        favorite
    );

    favoriteButton.setAttribute(
        "aria-label",
        favorite
            ? "즐겨찾기 해제"
            : "즐겨찾기 추가"
    );

    favoriteButton.setAttribute(
        "title",
        favorite
            ? "즐겨찾기 해제"
            : "즐겨찾기 추가"
    );
}


/* ==============================
   전체 즐겨찾기
============================== */

function openAllFavorites() {
    stopAutoLearning();
    currentMode = "all-favorites";
    currentIndex = 0;

    refreshAllFavorites();

    weekTitle.textContent = "전체 즐겨찾기";

    showStudyScreen();

    if (currentWords.length === 0) {
        showEmptyFavorites();
        return;
    }

    enableStudyControls();
    showCurrentWord();
}


function refreshAllFavorites() {
    const favorites = getFavorites();

    currentWords = allWords.filter((item) => {
        return favorites.includes(
            getWordId(item)
        );
    });
}


/* ==============================
   현재 주차 즐겨찾기
============================== */

function openWeekFavorites() {
    stopAutoLearning();
    /*
        주차를 먼저 선택하지 않은 상태에서는
        전체 즐겨찾기로 연결한다.
    */
    if (!selectedWeek) {
        openAllFavorites();
        return;
    }

    currentMode = "week-favorites";
    currentIndex = 0;

    refreshWeekFavorites();

    weekTitle.textContent =
        `${selectedWeek} 즐겨찾기`;

    showStudyScreen();

    if (currentWords.length === 0) {
        showEmptyFavorites();
        return;
    }

    enableStudyControls();
    showCurrentWord();
}


function refreshWeekFavorites() {
    const favorites = getFavorites();

    currentWords = allWords.filter((item) => {
        const itemWeek =
            String(item.week || "").trim();

        return (
            sameWeek(itemWeek, selectedWeek) &&
            favorites.includes(getWordId(item))
        );
    });
}


/* ==============================
   현재 즐겨찾기 목록 다시 만들기
============================== */

function refreshCurrentFavorites() {
    if (currentMode === "all-favorites") {
        refreshAllFavorites();
        return;
    }

    if (currentMode === "week-favorites") {
        refreshWeekFavorites();
    }
}


/* ==============================
   즐겨찾기 없음 화면
============================== */

function showEmptyFavorites() {
    stopAutoLearning();
    stopReading();
    currentWords = [];
    currentIndex = 0;

    currentNumber.textContent = "0";
    totalNumber.textContent = "0";

    kanji.lang = "ko";
    kanji.textContent = "즐겨찾기 없음";
    kanji.classList.add(
        "empty-favorite-title"
    );

    emptyMessage.textContent = currentMode === "week-favorites"
        ? `${selectedWeek}에 즐겨찾기한 단어가 없습니다.`
        : "단어 카드 오른쪽 위의 별을 눌러 추가하세요.";

    favoriteButton.classList.add("hidden");

    disableStudyControls();

}


/* ==============================
   현재 단어 표시
============================== */

function showCurrentWord() {
    if (currentWords.length === 0) {
        return;
    }

    enableStudyControls();

    kanji.lang = "ja";
    kanji.classList.remove(
        "empty-favorite-title"
    );

    const item = currentWords[currentIndex];

    kanji.textContent =
        String(item.kanji || "").trim();

    hiragana.textContent =
        String(item.hiragana || "").trim();


    meaning.textContent =
        String(item.meaning || "").trim();

    currentNumber.textContent =
        String(currentIndex + 1);

    totalNumber.textContent =
        String(currentWords.length);

    updateFavoriteButton();
    hideAnswer();
}


/* ==============================
   정답 표시
============================== */

const answerButtons = answerArea.querySelectorAll(".answer-toggle");
const meaningToggle = document.getElementById("meaning-toggle");
const readingToggle = document.getElementById("reading-toggle");
const optionsButton = document.getElementById("options-button");
const optionsDialog = document.getElementById("study-options");
const hideMeaningCheckbox = document.getElementById("hide-meaning");
const hideReadingCheckbox = document.getElementById("hide-reading");
const optionRows = [
    { key: "hideMeaning", button: meaningToggle, checkbox: hideMeaningCheckbox },
    { key: "hideReading", button: readingToggle, checkbox: hideReadingCheckbox }
];

function hasHiddenAnswers() {
    return studyOptions.hideMeaning || studyOptions.hideReading;
}

function applyStudyOptions() {
    for (const { key, button, checkbox } of optionRows) {
        checkbox.checked = studyOptions[key];
        // Always-visible fields cannot be hidden by a tap.
        button.setAttribute("aria-disabled", String(!studyOptions[key]));
    }

    const guide = cardContent.querySelector(".card-guide");
    guide.textContent = studyOptions.hideMeaning && studyOptions.hideReading
        ? "읽기와 뜻을 각각 눌러 확인하세요."
        : studyOptions.hideMeaning ? "한국어 뜻을 눌러 확인하세요."
        : studyOptions.hideReading ? "히라가나를 눌러 확인하세요."
        : "읽기와 뜻을 함께 확인하세요.";
}

function updateStudyOptions() {
    for (const { key, checkbox } of optionRows) {
        studyOptions[key] = checkbox.checked;
    }
    try {
        localStorage.setItem(STUDY_OPTIONS_KEY, JSON.stringify(studyOptions));
    } catch (error) {
        console.warn("학습 옵션을 저장하지 못했습니다.", error);
    }
    applyStudyOptions();
    if (currentWords.length) {
        autoLearningPhase = "question";
        hideAnswer();
    }
}

optionsButton.addEventListener("click", () => {
    applyStudyOptions();
    // Pause the learning clock while adjusting settings.
    if (autoLearningTimer) {
        clearTimeout(autoLearningTimer);
        autoLearningTimer = null;
    }
    optionsDialog.showModal();
});

optionsDialog.addEventListener("close", () => {
    if (autoLearning) scheduleAutoLearning();
});

optionRows.forEach(({ checkbox }) => {
    checkbox.addEventListener("change", updateStudyOptions);
});
const emptyMessage = document.getElementById("empty-message");

const speechStatus = document.getElementById("speech-status");
const synthesis = window.speechSynthesis;
let activeSpeech = null;

// 브라우저가 음성 목록을 미리 불러오도록 요청한다.
synthesis?.getVoices();

function stopReading() {
    speechStatus.textContent = "";
    if (!activeSpeech) return;
    activeSpeech = null;
    synthesis.cancel();
}

function playReading() {
    stopReading();
    if (!synthesis || !window.SpeechSynthesisUtterance) {
        speechStatus.textContent = "이 브라우저는 음성 재생을 지원하지 않습니다. 네이버사전을 이용해 주세요.";
        return;
    }

    const voices = synthesis.getVoices();
    const voice = voices.find(v => /^ja[-_]JP$/i.test(v.lang))
        || voices.find(v => /^ja([-_]|$)/i.test(v.lang));
    if (!voice) {
        speechStatus.textContent = voices.length
            ? "기기 음성 설정에서 일본어 음성을 추가해 주세요."
            : "음성을 불러올 수 없습니다. 일본어 음성 설정을 확인하고 다시 눌러 주세요.";
        return;
    }

    const speech = new SpeechSynthesisUtterance(hiragana.textContent);
    speech.lang = "ja-JP";
    speech.voice = voice;
    activeSpeech = speech;
    speech.onend = () => {
        if (activeSpeech === speech) activeSpeech = null;
    };
    speech.onerror = () => {
        if (activeSpeech !== speech) return;
        activeSpeech = null;
        speechStatus.textContent = "발음을 재생할 수 없습니다. 일본어 음성 설정을 확인해 주세요.";
    };
    try {
        synthesis.speak(speech);
    } catch {
        speech.onerror();
    }
}

document.getElementById("play-reading").addEventListener("click", playReading);
window.addEventListener("pagehide", stopReading);

function showAnswer() {
    if (!currentWords.length) return;
    answerButtons.forEach(button => button.setAttribute("aria-expanded", "true"));
}

function hideAnswer() {
    stopReading();
    for (const { key, button } of optionRows) {
        button.setAttribute("aria-expanded", String(!studyOptions[key]));
    }
}

/* ==============================
   이전·다음
============================== */

function moveNext() {
    if (currentWords.length === 0) {
        return;
    }

    currentIndex += 1;

    if (currentIndex >= currentWords.length) {
        currentIndex = 0;
    }

    showCurrentWord();
}


function movePrevious() {
    if (currentWords.length === 0) {
        return;
    }

    currentIndex -= 1;

    if (currentIndex < 0) {
        currentIndex =
            currentWords.length - 1;
    }

    showCurrentWord();
}


/* ==============================
   단어 순서 섞기
============================== */

function shuffleWords() {
    if (currentWords.length === 0) {
        return;
    }

    for (
        let index = currentWords.length - 1;
        index > 0;
        index -= 1
    ) {
        const randomIndex = Math.floor(
            Math.random() * (index + 1)
        );

        const temporary = currentWords[index];

        currentWords[index] =
            currentWords[randomIndex];

        currentWords[randomIndex] =
            temporary;
    }

    currentIndex = 0;
    showCurrentWord();
}

/* ==============================
   네이버사전
============================== */
function openNaverDictionary() {
    if (currentWords.length === 0) {
        return;
    }

    const item = currentWords[currentIndex];

    const searchWord =
        String(item.kanji || "").trim();

    if (!searchWord) {
        return;
    }

    const searchUrl =
        "https://ja.dict.naver.com/#/search?query=" +
        encodeURIComponent(searchWord);

    window.open(
        searchUrl,
        "_blank",
        "noopener,noreferrer"
    );
}

/* ==============================
   화면 전환
============================== */

function showStudyScreen() {
    weekScreen.classList.add("hidden");
    studyScreen.classList.remove("hidden");
}


function returnToWeekList() {
    stopReading();

    stopAutoLearning();
    studyScreen.classList.add("hidden");
    weekScreen.classList.remove("hidden");

    currentMode = "week";
    currentWords = [];
    currentIndex = 0;

    /*
        selectedWeek은 초기화하지 않는다.
        즐겨찾기 화면에서 주차 목록으로 돌아간 뒤
        다시 주차를 선택하면 새 값으로 바뀐다.
    */
}


function disableStudyControls() {
    previousButton.disabled = true;
    nextButton.disabled = true;
    shuffleButton.disabled = true;
    cardContent.querySelector(".card-guide").hidden = true;
    answerArea.hidden = true;
    emptyMessage.hidden = false;
    naverDictionaryButton.disabled = true;
}


function enableStudyControls() {
    previousButton.disabled = false;
    nextButton.disabled = false;
    shuffleButton.disabled = false;
    cardContent.querySelector(".card-guide").hidden = false;
    answerArea.hidden = false;
    emptyMessage.hidden = true;
    naverDictionaryButton.disabled = false;
}

/* ==============================
   자동학습
============================== */

function updateAutoLearningButtons() {

    if (autoLearning) {

        autoMinusButton.disabled = false;
        autoPlusButton.disabled = false;

        autoLearningButton.textContent =
            `자동학습 ON\n${autoLearningSeconds}초`;

        autoLearningButton.classList.add(
            "active"
        );

    } else {

        autoMinusButton.disabled = true;
        autoPlusButton.disabled = true;

        autoLearningButton.textContent =
            `자동학습\n${autoLearningSeconds}초`;

        autoLearningButton.classList.remove(
            "active"
        );
    }
}


let screenLock = null;
let pendingLock = null;

function releaseScreenLock() {
    pendingLock = null;
    const lock = screenLock;
    screenLock = null;
    lock?.release().catch(() => {});
}

async function syncScreenLock() {
    if (!autoLearning || document.visibilityState !== "visible") {
        releaseScreenLock();
        return;
    }
    if (pendingLock || (screenLock && !screenLock.released)) return;

    const request = Symbol();
    pendingLock = request;
    try {
        if (!navigator.wakeLock) return;
        const lock = await navigator.wakeLock.request("screen");
        // 요청 도중 중지하거나 탭을 전환했다면 이전 요청만 해제한다.
        if (pendingLock !== request || document.hidden) {
            await lock.release();
            return;
        }
        screenLock = lock;
        lock.addEventListener("release", () => {
            if (screenLock === lock) screenLock = null;
        }, { once: true });
    } catch {
        // 절전 모드나 권한 제한으로 거부되어도 학습은 계속한다.
    } finally {
        if (pendingLock === request) pendingLock = null;
    }
}

document.addEventListener("visibilitychange", syncScreenLock);
window.addEventListener("pagehide", releaseScreenLock);
window.addEventListener("pageshow", syncScreenLock);

function startAutoLearning() {

    if (currentWords.length === 0) {
        return;
    }

    autoLearning = true;
    syncScreenLock();
    autoLearningPhase = "question";

    /*
        자동학습 시작 시 현재 단어는
        문제 상태로 다시 보여준다.
    */
    hideAnswer();

    updateAutoLearningButtons();

    scheduleAutoLearning();
}


function stopAutoLearning() {

    autoLearning = false;
    releaseScreenLock();
    autoLearningPhase = "question";

    if (autoLearningTimer) {

        clearTimeout(autoLearningTimer);

        autoLearningTimer = null;
    }

    updateAutoLearningButtons();
}


function toggleAutoLearning() {

    if (autoLearning) {

        stopAutoLearning();

    } else {

        startAutoLearning();
    }
}


function scheduleAutoLearning() {

    if (!autoLearning || optionsDialog.open) {
        return;
    }

    /*
        기존 타이머가 있으면 제거
    */
    if (autoLearningTimer) {

        clearTimeout(autoLearningTimer);
    }

    autoLearningTimer = setTimeout(
        runAutoLearningStep,
        autoLearningSeconds * 1000
    );
}


function runAutoLearningStep() {

    if (!autoLearning) {
        return;
    }

    if (currentWords.length === 0) {

        stopAutoLearning();

        return;
    }


    /*
        문제 단계
        ↓
        정답 표시
    */
    if (autoLearningPhase === "question" && !hasHiddenAnswers()) {
        moveNext();
        scheduleAutoLearning();
        return;
    }

    if (autoLearningPhase === "question") {

        showAnswer();

        autoLearningPhase = "answer";

        scheduleAutoLearning();

        return;
    }


    /*
        정답 단계
        ↓
        다음 단어
    */
    if (autoLearningPhase === "answer") {

        currentIndex += 1;

        /*
            마지막 단어까지 갔으면
            다시 첫 번째 단어부터
        */
        if (
            currentIndex >= currentWords.length
        ) {

            currentIndex = 0;
        }

        showCurrentWord();

        /*
            showCurrentWord에서
            자동으로 정답이 가려짐
        */

        autoLearningPhase = "question";

        scheduleAutoLearning();
    }
}


/* ==============================
   자동학습 시간 감소
============================== */

function decreaseAutoLearningTime() {

    if (!autoLearning) {
        return;
    }

    if (
        autoLearningSeconds <=
        MIN_AUTO_SECONDS
    ) {

        alert("최소값 1 입니다.");

        return;
    }

    autoLearningSeconds -= 1;

    updateAutoLearningButtons();

    /*
        변경된 시간을 현재 단계부터
        바로 적용
    */
    scheduleAutoLearning();
}


/* ==============================
   자동학습 시간 증가
============================== */

function increaseAutoLearningTime() {

    if (!autoLearning) {
        return;
    }

    if (
        autoLearningSeconds >=
        MAX_AUTO_SECONDS
    ) {

        alert("최대값 10 입니다.");

        return;
    }

    autoLearningSeconds += 1;

    updateAutoLearningButtons();

    /*
        변경된 시간을 현재 단계부터
        바로 적용
    */
    scheduleAutoLearning();
}


/* ==============================
   버튼 이벤트
============================== */

answerButtons.forEach(button => {
    button.addEventListener("click", () => {
        if (button.getAttribute("aria-disabled") === "true") return;
        const expanded = button.getAttribute("aria-expanded") === "true";
        if (expanded && button.id === "reading-toggle") {
            stopReading();
        }
        button.setAttribute("aria-expanded", String(!expanded));
    });
});

/* 별 버튼: 즐겨찾기 추가·해제 */
favoriteButton.addEventListener(
    "click",
    toggleFavorite
);


/*
    특정 주차 안의 즐겨찾기 버튼:
    현재 선택한 주차의 즐겨찾기만 조회
*/
favoriteListButton.addEventListener(
    "click",
    openWeekFavorites
);


/*
    메인 화면의 즐겨찾기 버튼:
    모든 주차의 즐겨찾기 조회
*/
mainFavoriteButton.addEventListener(
    "click",
    openAllFavorites
);


previousButton.addEventListener(
    "click",
    movePrevious
);


nextButton.addEventListener(
    "click",
    moveNext
);


shuffleButton.addEventListener(
    "click",
    shuffleWords
);


backButton.addEventListener(
    "click",
    returnToWeekList
);

naverDictionaryButton.addEventListener(
    "click",
    openNaverDictionary
);
autoLearningButton.addEventListener(
    "click",
    toggleAutoLearning
);


autoMinusButton.addEventListener(
    "click",
    decreaseAutoLearningTime
);


autoPlusButton.addEventListener(
    "click",
    increaseAutoLearningTime
);
/* ==============================
   프로그램 시작
============================== */

applyStudyOptions();
updateAutoLearningButtons();
loadWords();
