import csv
import json
import subprocess

cases = []
with open('/Users/jaiyeon/Desktop/my-agent/eval/cases.csv', 'r', encoding='utf-8') as f:
    reader = csv.DictReader(f)
    for row in reader:
        if row['id'] in ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09', 'C10']:
            cases.append(row)

results = []
for case in cases:
    case_id = case['id']
    input_str = case['입력']
    
    parts = input_str.split(' | ')
    city = None
    activity = None
    dress = None
    fashion_style = None
    
    for part in parts:
        if part.startswith('지역:'):
            city = part.replace('지역:', '').strip()
        elif part.startswith('활동:'):
            activity = part.replace('활동:', '').strip()
        elif part.startswith('꾸밈:'):
            dress = part.replace('꾸밈:', '').strip()
        elif part.startswith('패션 스타일:'):
            fashion_style = part.replace('패션 스타일:', '').strip()
    
    valid_cities = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '수원', '제주']
    valid_dress = ['안꾸', '꾸안꾸', '꾸꾸']
    valid_fashion = ['남성 스타일', '여성 스타일', '유니섹스']
    
    errors = []
    if city not in valid_cities:
        errors.append(f"목록에 없는 도시: {city}")
    else:
        try:
            activity_int = int(activity)
            if activity_int < 1 or activity_int > 5:
                errors.append(f"활동 범위 밖: {activity}")
        except ValueError:
            errors.append(f"활동 정수 아님: {activity}")
    
    if dress not in valid_dress:
        errors.append(f"지원하지 않는 꾸밈: {dress}")
    
    if fashion_style not in valid_fashion:
        errors.append(f"지원하지 않는 패션 스타일: {fashion_style}")
    
    if errors:
        result = ' | '.join(errors)
    else:
        dress_map = {'안꾸': '안꾸', '꾸안꾸': '꾸안꾸', '꾸꾸': '꾸꾸'}
        fashion_map = {'남성 스타일': 'masculine', '여성 스타일': 'feminine', '유니섹스': 'unisex'}
        
        payload = json.dumps({
            'city': city,
            'activity': activity,
            'style': dress_map[dress],
            'fashion_style': fashion_map[fashion_style]
        })
        
        try:
            proc = subprocess.run(
                ['curl', '-s', '-X', 'POST', 'http://localhost:3000/api/recommend',
                 '-H', 'Content-Type: application/json',
                 '-d', payload],
                capture_output=True, text=True, timeout=10
            )
            if proc.returncode == 0 and proc.stdout:
                data = json.loads(proc.stdout)
                forecast = data.get('forecast', {})
                options = data.get('options', [])
                
                forecast_summary = f"기온:{forecast.get('temperature')}°C, 풍속:{forecast.get('windSpeed')}m/s, 강수:{forecast.get('precipitation')}mm, 기호:{forecast.get('symbol')}, 강수예정:{forecast.get('rainAmount')}mm"
                
                candidates = []
                for opt in options:
                    items = ', '.join(opt.get('items', []))
                    reasons = []
                    for r in opt.get('reasons', []):
                        if r:
                            reasons.append(r)
                    reasons_str = '; '.join(reasons) if reasons else ''
                    candidates.append(f"{opt.get('name')}: {items} | {reasons_str}")
                
                result = f"날씨: {forecast_summary} | 후보: {'; '.join(candidates)}"
            else:
                result = f"API 오류: {proc.stderr or '응답 없음'}"
        except Exception as e:
            result = f"처리 오류: {str(e)}"
    
    results.append({'id': case_id, '입력': input_str, '결과': result})

with open('/Users/jaiyeon/Desktop/my-agent/work/run1.csv', 'w', encoding='utf-8', newline='') as f:
    writer = csv.DictWriter(f, fieldnames=['id', '입력', '결과'])
    writer.writeheader()
    writer.writerows(results)

print("완료: work/run1.csv 생성 (C01~C10)")
for r in results:
    print(f"{r['id']}: {r['결과'][:100]}...")
