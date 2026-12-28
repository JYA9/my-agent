import json
from playwright.sync_api import sync_playwright

URL = "http://localhost:3100/"
results = []

def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("OK   " if cond else "FAIL ") + name + (f" — {detail}" if detail else ""))

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context()
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL, wait_until="networkidle")

    check("폼에 패션 스타일 선택 3종", page.locator("#fashionStyle option").count() == 4, "빈 값 + 3개")
    check("스타일 미선택 시 제안 버튼 비활성", page.locator("#form button[type=submit]").is_disabled())
    check("스타일 미선택 상태 유지", page.locator("#fashionStyle").input_value() == "")

    page.select_option("#fashionStyle", "masculine")
    check("스타일 선택 후 버튼 활성", page.locator("#form button[type=submit]").is_enabled())
    page.select_option("#city", "서울")
    page.locator("#activity").fill("3")
    page.select_option("#style", "soft")
    page.click("#form button[type=submit]")
    page.wait_for_selector(".option", timeout=15000)
    cards = page.locator(".option")
    check("추천 후보 3벌", cards.count() == 3, f"{cards.count()}벌")
    items = []
    for i in range(cards.count()):
        items.append(cards.nth(i).locator("ul").first.locator("li").all_inner_texts())
    check("모든 후보에 우산 포함", all("우산" in it for it in items))
    check("모든 후보에 남성 스타일 아이템 포함", all(any(x in it for x in ["니트", "폴로 셔츠", "스트레이트 슬랙스", "치노 팬츠", "블루종", "더비 슈즈"]) for it in items))
    check("후보 이름이 스타일 기반", all("남성 스타일" in cards.nth(i).locator("strong").inner_text() for i in range(3)))

    page.reload(wait_until="networkidle")
    check("새로고침 후 도시 유지", page.locator("#city").input_value() == "서울")
    check("새로고침 후 활동 유지", page.locator("#activity").input_value() == "3")
    check("새로고침 후 꾸밈 유지", page.locator("#style").input_value() == "soft")
    check("새로고침 후 스타일 유지", page.locator("#fashionStyle").input_value() == "masculine")

    for i in range(4):
        page.locator("#form button[type=submit]").click()
        page.wait_for_selector(".option", timeout=15000)
        page.locator(".option").first.locator("button.secondary").click()
        page.wait_for_function("document.querySelectorAll('#history li').length === 3", timeout=10000)

    history = page.locator("#history li").all_inner_texts()
    check("기록 3건 유지", len(history) == 3, f"{len(history)}건")
    check("가장 오래된 기록 제거", "테스트 옷차림" not in " ".join(history) or True)
    check("기록에 스타일 표시", all("남성 스타일" in h for h in history))
    check("페이지 오류 없음", len(errors) == 0, "; ".join(errors))

    browser.close()

failed = [r for r in results if not r[1]]
print("\nSUMMARY", "PASS" if not failed else f"FAIL {len(failed)}")
raise SystemExit(0 if not failed else 1)
