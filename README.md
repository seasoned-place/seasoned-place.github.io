# Seasoned Place

Project website for **Seasoned Place: Benchmarking Spatial Understanding for Seasoned Robots**.

[Project page](https://seasoned-place.github.io/) · [arXiv](https://arxiv.org/abs/2612.41439) · [Dataset](https://huggingface.co/datasets/Y-Jang/seasoned-place) · [Task Evaluation Code](https://github.com/JeonghwaHeo/seasoned-place) · [Preseasoned-SLAM](https://seasoned-place.github.io/preseasoned-slam.html)

## Preview locally

Run `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root and open [the local site](http://127.0.0.1:8765/). The 3D viewers and charts load data over HTTP. No build or package installation is needed.

## Edit the site

- `index.html` contains the article and `preseasoned-slam.html` contains the method guide. Both pages include the same BibTeX citation.
- `evaluation.js` and `comparisons.js` render the results using `assets/task-results.json`.
- `opening/` contains the intro. `assets/` contains the interactive examples, videos, figures and fonts.

To edit the article in the browser, use [local copy mode](http://127.0.0.1:8765/?at=live&edit=1#overview). Drafts stay in that browser. Export the edited HTML, review the changes and replace `index.html`.

## Publish

In **Settings → Pages**, select **Deploy from a branch**, **main** and **/ (root)**. GitHub Pages publishes changes pushed to `main`. Keep `.nojekyll` at the root so GitHub serves the static files directly.
