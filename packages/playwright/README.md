# @lightpath-dev/playwright

A Playwright Test fixture for [Lightpath](https://github.com/Unknown-333/Lightpath#readme). While `lightpath dev` runs your app with `"cdpPort"` set, each test's report shows the browser and server lines its clicks ran, and the lines that didn't. Without `lightpath dev`, your tests run as before.

```ts
import { expect, test } from '@lightpath-dev/playwright';
```

Setup, the report's format and the limits: [docs/playwright-test.md](https://github.com/Unknown-333/Lightpath/blob/main/docs/playwright-test.md).
