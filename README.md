# Photo Remix

A browser-based photo transformation tool built with TensorFlow.js, JavaScript, and HTML Canvas.

**[Try Photo Remix](https://photoremix.co)**

Upload a photo, choose a look, and download a 1024 × 1024 PNG. Everything is processed in your browser. No account, photo uploads to a server, or AI credits required.

## Looks

| Comic | Pixel | Mosaic |
| :---: | :---: | :---: |
| ![Comic example](dist/examples/abstract-comic-v17.jpg) | ![Pixel example](dist/examples/abstract-pixel-v17.jpg) | ![Mosaic example](dist/examples/abstract-mosaic-v14.jpg) |
| Illustrated colors and ink | Crisp retro pixel art | Thousands of miniature artworks |

## How it works

- **TensorFlow.js:** helps process images and apply machine learning effects directly in your browser.
- **JavaScript:** powers the tool and its interactions.
- **HTML Canvas:** draws the finished image so you can download it.

The mosaic matches thousands of tiny artworks by color to recreate your photo.

<details>
<summary>Run locally</summary>

Clone the repository and serve the site with Python 3:

```bash
git clone https://github.com/erking06/photo-remix.git
cd photo-remix
python3 -m http.server 8000 --directory dist
```

Open [localhost:8000](http://localhost:8000). Analytics is disabled in local copies.

</details>

## License and credits

Original source: [Apache-2.0](LICENSE).

- [TensorFlow.js](https://www.tensorflow.org/js), [style-transfer models](dist/vendor/NOTICE.txt), and [MediaPipe segmentation](dist/avatar-models/NOTICE.txt)
- [Art Institute of Chicago public-domain artwork](dist/mosaic-credits.json)
- Original [brand assets](dist/brand/NOTICE.txt)
