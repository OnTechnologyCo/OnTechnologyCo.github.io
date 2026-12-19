# K-Biz n8n AI 자동화 키트 v1.0.0 설치 가이드

## 1. n8n 무료 셀프호스팅 1줄 실행 (Docker)
```bash
docker run -it --rm --name n8n -p 5678:5678 -e GENERIC_TIMEZONE="Asia/Seoul" -e TZ="Asia/Seoul" -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```
브라우저에서 `http://localhost:5678` 접속 후 계정을 생성하세요.

## 2. 워크플로우 5종 가져오기 (30초)
1. n8n 우측 상단 메뉴(`...`) → **Import from File** 클릭
2. `workflows/` 폴더의 `.json` 파일 선택 (또는 웹페이지에서 JSON 복사 후 캔버스에 `Ctrl+V`)
3. 각 노드(Google Sheets, Telegram, Gmail, SMTP)의 **Credential** 연결
4. `.env.example`을 참고해 환경변수 설정 후 우측 상단 **Active** 토글 ON

## 3. 포함 워크플로우 5종
1. `01-smartstore-coupang-daily-margin-alert.json`: 2026 스마트스토어(5.83%)·쿠팡(10.8%) 일일 순마진·부가세 집계 및 저마진 경고
2. `02-korean-tax-invoice-receipt-vat-tracker.json`: 세금계산서·영수증 이메일 AI JSON 추출 + 부가세 10% 교차 검증 장부 기록
3. `03-seller-cs-inquiry-ai-draft-responder.json`: 고객 CS·교환/반품 긴급도 분류 + AI 한국어 답변 초안 자동 작성
4. `04-b2b-quote-invoice-followup-automation.json`: B2B 견적서(견적번호·VAT 10%) 자동 발송 + 72시간 미응답 팔로업
5. `05-korean-business-news-competitor-briefing.json`: 매일 오전 8시(KST) 업계·경쟁사 뉴스 AI 3줄 요약 브리핑

## 4. 연동 무료 웹 도구 (OnTechnologyCo)
- 셀러마진 프로 v2.0: https://ontechnologyco.github.io/seller-margin-pro/
- 월급뚝딱 2026·2027 (PaySlip Pro): https://ontechnologyco.github.io/payslip-2026-pro/
