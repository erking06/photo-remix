# Portrait Remix

**A free, browser-local image tool for creative profile pictures.**

Upload a photo, choose Comic, Pixel, or Mosaic, and download a 1024 × 1024 PNG. Switch looks without uploading again. The app processes images on your device without paid AI credits or an image-processing server.

## Looks

- **Comic:** illustrated shading and ink details, with an optional graphic or white background. The original background is kept by default.
- **Pixel:** crisp nearest-neighbor pixel art with 160 × 160 (Fine), 128 × 128 (Medium), or 96 × 96 (Bold) grids.
- **Mosaic:** rebuild your image from 4,096 miniature artworks drawn from a collection of 374 public-domain images.

The optional Custom AI Style control lets you use your own reference image.

## How it works

| Technology | Purpose |
| --- | --- |
| [TensorFlow.js](https://www.tensorflow.org/js) | Runs local image calculations and pretrained models. |
| MediaPipe | Helps separate a person from their background when the model is confident. |
| JavaScript and Canvas | Handle the image, graphic effects, mosaic construction and PNG export. |
| WebAssembly | Accelerates local model execution. |

Comic and Pixel combine image-processing rules with optional pretrained person segmentation. Custom AI Style uses two pretrained style-transfer models. Mosaic matches image colors to miniature artworks using a separate, non-ML algorithm. No portrait model is trained from scratch.

Results depend on the source photo; use a clear, well-lit close-up for best results. Custom style transfer works at a lower inference resolution and upscales the output.

## Use it

Visit the website, upload a photo, choose a look, and download. The site and repository are currently private while the product is being tested.

<details>
<summary>Run locally from the source</summary>

You need Git and Python 3.

```bash
git clone https://github.com/erking06/portrait-remix.git
cd portrait-remix
python3 -m http.server 8000 --directory dist
```

Open [localhost:8000](http://localhost:8000). Access to this private repo is required.

</details>

## Credits

- [TensorFlow.js](https://www.tensorflow.org/js) and the pretrained style models based on [Reiichiro Nakano's open-source work](https://github.com/reiinakano/arbitrary-image-stylization-tfjs) and Google Magenta research: [model notices](dist/vendor/NOTICE.txt).
- Apache-licensed MediaPipe person segmentation: [model notice](dist/avatar-models/NOTICE.txt).
- Public-domain mosaics: [Art Institute of Chicago artwork credits](dist/mosaic-credits.json).
- Original application source: [Apache-2.0](LICENSE). Separately licensed private-preview UI components and personal test images are not included.

The Double Frame icon and wordmark are original design assets. See [brand notice](dist/brand/NOTICE.txt).
