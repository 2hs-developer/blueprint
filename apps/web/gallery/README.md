# 화면 부품 모아 보기

흐름 ①의 웹 부품(`apps/web/components/start`)을 상태마다 볼 수 있는 페이지다. 앱의 주소가 아니므로 배포한 웹에서는 열리지 않는다.

```bash
node apps/web/gallery/build.mjs          # dist/index.html을 만든다. 브라우저로 연다
node apps/web/gallery/check.mjs          # 확정된 화면(docs/design/flows/start.html)과 위치를 비교한다
```

`dist/`는 저장소에 올리지 않는다. 비교에는 Chrome이 필요하다(`CHROME`으로 위치를 바꾼다).
