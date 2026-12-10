# site

The documentation and gallery site. `node scripts/build-site.mjs` builds it into `site/dist` (ignored by git)
from the markdown in this repository, with no dependencies. `gallery.json` lists the films; the videos
themselves live on GitHub Releases. `.github/workflows/pages.yml` builds it on every change and deploys it from `main`.
