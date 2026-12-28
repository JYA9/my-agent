import json, time
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8000/app/index.html"
results = []
errors = []

def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("OK   " if cond else "FAIL ") + name + (f" — {detail}" if detail else ""))

def cand_items(page, i):
    return page.locator(".candidate").nth(i).locator(".item-list li").all_inner_texts()

def cand_names(page):
    return page.locator(".candidate h3").all_inner_texts()

def history_items(page):
    return page.locator("#history-list .history-item").count()

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, channel="chrome")
    ctx = browser.new_context()
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
    page.goto(URL, wait_until="networkidle")

    # --- 초기값 / 기준 9 ---
    check("초기 도시 서울", page.locator("#city").input_value() == "서울", page.locator("#city").input_value())
    check("초기 활동 3", page.locator("#activity").input_value() == "3", page.locator("#activity").input_value())
    check("초기 꾸밈 꾸안꾸", page.locator("#dress").input_value() == "soft")
    check("초기 스타일 남성 스타일", page.locator("#fashion").input_value() == "masculine")
    check("기본 날씨 7.6도/13시", page.locator("#temp").inner_text() == "7.6" and "13:00" in page.locator("#weather-time").inner_text(), page.locator("#weather-time").inner_text())
    check("후보 3벌", page.locator(".candidate").count() == 3, str(page.locator(".candidate").count()))
    check("기본 후보 1번 남성 기본", "남성 스타일 기본" in cand_names(page)[0], cand_names(page)[0])
    check("기본 후보 1번 아이템", cand_items(page, 0) == ["니트", "스트레이트 슬랙스", "블루종", "더비 슈즈", "우산"], str(cand_items(page, 0)))
    check("알림 미리보기에 추천과 우산 포함", "추천:" in page.locator("#notif-body").inner_text() and "우산: 포함" in page.locator("#notif-body").inner_text(), page.locator("#notif-body").inner_text())

    # --- 기준 13: 모든 후보가 남성 스타일 ---
    masc_items = {
        "tops": ["니트", "폴로 셔츠", "셔츠"],
        "bottoms": ["스트레이트 슬랙스", "데님 팬츠", "기모 팬츠"],
        "shoes": ["더비 슈즈", "스니커즈"],
        "outer": ["바람막이", "블루종", "코트"],
    }
    ok_all_masc = True
    for i in range(3):
        items = cand_items(page, i)
        if not any(x in items for x in masc_items["tops"] + masc_items["bottoms"] + masc_items["shoes"] + masc_items["outer"]):
            ok_all_masc = False
        if "우산" not in items:
            ok_all_masc = False
    check("모든 후보 남성 스타일 아이템/우산", ok_all_masc, str([cand_items(page, i) for i in range(3)]))

    # --- 기준 11: 다른 도시로 변경 ---
    page.select_option("#city", "부산")
    page.wait_for_timeout(200)
    check("도시 변경 후 부산 날씨 8.5/1.9", page.locator("#temp").inner_text() == "8.5" and page.locator("#wind").inner_text() == "1.9 m/s", f"{page.locator('#temp').inner_text()} / {page.locator('#wind').inner_text()}")
    check("도시 변경 후 기준 시각 15시", "15:00" in page.locator("#weather-time").inner_text(), page.locator("#weather-time").inner_text())
    check("도시 변경 후 후보 3벌", page.locator(".candidate").count() == 3)
    check("도시 변경 후 추천에 부산", "부산" in page.locator("#notif-body").inner_text(), page.locator("#notif-body").inner_text())
    check("도시 변경 후 우산 없음(비 예보 없음)", "우산: 없음" in page.locator("#notif-body").inner_text(), page.locator("#notif-body").inner_text())
    check("도시 변경 후 후보 3벌 모두 우산 없음", all("우산" not in cand_items(page, i) for i in range(3)), str([cand_items(page, i) for i in range(3)]))

    page.select_option("#city", "제주")
    page.wait_for_timeout(200)
    check("제주 날씨 12.1/5.3", page.locator("#temp").inner_text() == "12.1" and page.locator("#wind").inner_text() == "5.3 m/s", f"{page.locator('#temp').inner_text()} / {page.locator('#wind').inner_text()}")
    check("제주 비/눈 시점·양 표시", "15:00–17:00" in page.locator("#rain-list").inner_text() and "0.2mm" in page.locator("#rain-list").inner_text(), page.locator("#rain-list").inner_text())
    check("제주 후보 모두 우산", all("우산" in cand_items(page, i) for i in range(3)), str([cand_items(page, i) for i in range(3)]))
    check("제주 알림 우산 포함", "우산: 포함" in page.locator("#notif-body").inner_text())

    # --- 기준 14: 스타일 변경 후 다음 추천 반영 (리로드 없이) ---
    page.select_option("#city", "서울")
    page.wait_for_timeout(200)
    page.select_option("#fashion", "feminine")
    page.wait_for_timeout(200)
    names_f = cand_names(page)
    items_f = [cand_items(page, i) for i in range(3)]
    check("여성 스타일 변경 즉시 후보명에 반영", all("여성 스타일" in n for n in names_f), str(names_f))
    check("여성 스타일 모든 후보에 여성 아이템", all(
        any(x in it for x in ["보트넥 니트", "셔츠", "니트 블라우스"])
        and any(x in it for x in ["부츠컷 슬랙스", "와이드 데님", "스커트"])
        and "플랫 슈즈" in it
        for it in items_f
    ), str(items_f))
    page.select_option("#fashion", "unisex")
    page.wait_for_timeout(200)
    names_u = cand_names(page)
    items_u = [cand_items(page, i) for i in range(3)]
    check("유니섹스 변경 즉시 후보명에 반영", all("유니섹스" in n for n in names_u), str(names_u))
    check("유니섹스 모든 후보에 유니섹스 아이템", all(
        any(x in it for x in ["맨투맨", "기본 티셔츠", "반팔 기본 티셔츠"])
        and any(x in it for x in ["와이드 데님", "조거 팬츠", "기모 팬츠"])
        and "스니커즈" in it
        for it in items_u
    ), str(items_u))
    page.select_option("#fashion", "masculine")
    page.wait_for_timeout(200)
    check("남성 스타일 복귀 반영", all("남성 스타일" in n for n in cand_names(page)) and any("더비 슈즈" in cand_items(page, i) for i in range(3)), str(cand_names(page)))

    # --- 기준 6: 최근 3건 기록 ---
    # 부산/활동3/꾸안꾸/남성 상태에서 후보 1,2,3,1 순서로 고르기
    page.select_option("#city", "부산")
    page.wait_for_timeout(200)
    for idx in [0, 1, 2, 0]:
        page.locator(".candidate .select").nth(idx).click()
        page.wait_for_timeout(150)
    check("기록 4번 고르기 후 3건", history_items(page) == 3, str(history_items(page)))
    stored = page.evaluate("() => JSON.parse(localStorage.getItem('outfit-history-v1') || '[]')")
    check("저장 기록 3건", len(stored) == 3, str(len(stored)))
    if len(stored) == 3:
        dates = [r["date"] for r in stored]
        check("최신 기록이 맨 앞", dates[0] >= dates[1] >= dates[2], str(dates))
        check("가장 오래된 첫 선택이 밀려남", stored[0]["option"]["name"] == "남성 스타일 기본", stored[0]["option"]["name"])
        check("기록에 이유 포함", all(r["option"]["reasons"] for r in stored))
    check("화면 기록 3건 표시", history_items(page) == 3)

    # --- 기준 9 보충: 새로고침 후 설정 유지 ---
    page.select_option("#city", "제주")
    page.select_option("#fashion", "feminine")
    page.fill("#activity", "5") if False else None
    page.locator("#activity").evaluate("(el) => { el.value = '5'; el.dispatchEvent(new Event('input', {bubbles:true})); }")
    page.wait_for_timeout(200)
    page.reload(wait_until="networkidle")
    check("새로고침 후 도시 유지", page.locator("#city").input_value() == "제주")
    check("새로고침 후 스타일 유지", page.locator("#fashion").input_value() == "feminine")
    check("새로고침 후 활동 유지", page.locator("#activity").input_value() == "5")
    check("새로고침 후 날씨 12.1", page.locator("#temp").inner_text() == "12.1")
    check("새로고침 후 후보 3벌", page.locator(".candidate").count() == 3)

    check("페이지 오류 없음", len(errors) == 0, "; ".join(errors[:3]))

    browser.close()

failed = [r for r in results if not r[1]]
print("\nSUMMARY", "PASS" if not failed else f"FAIL {len(failed)}")
for name, ok, detail in failed:
    print("FAILED:", name, "—", detail)
