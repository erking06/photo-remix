# Portrait Remix

An experimental, browser-local image project to learn machine learning by building useful things.

Upload a portrait, choose an artistic reference, and see what a pretrained neural network can do. Or turn the same portrait into a mosaic of tiny artwork images.

**No paid inference API. No tokens. No image uploads to a server.** The browser downloads the code and model assets, then runs them locally. Performance varies by device.

## Try it locally

```bash
git clone https://github.com/erking06/portrait-remix.git
cd portrait-remix
python3 -m http.server 8000 --directory dist
```

Open [http://localhost:8000](http://localhost:8000). No npm installation, API key, or account is needed. A local HTTP server is necessary for the bundled model files. Select **Create**, **Learn**, **Experiments**, **Train a model**, or **Mosaic**.

## What is happening?

### Style transfer — machine learning

```
Portrait ──→ normalized image tensor ─────────┐
                                              ├──→ transformer network ──→ result
Style reference ──→ style predictor (100 numbers) ─┘
```

A pretrained style predictor represents the reference with 100 numbers. A second network takes the portrait and the interpolated style representation to stylize the image. TensorFlow.js runs both models in the browser. The original models were trained by the upstream researchers, not by this project. Style strength controls interpolation. Optional detail preservation is traditional post-processing; turn it off to inspect the raw model output.

The experimental result depends on the image and reference and sometimes looks worse than the original. Native model inference is at 256 or 384 pixels. The PNG is upscaled to 1024 pixels.

### Training lab — learning from data

A separate one-neuron model learns the relation y = 2x + 1 from synthetic pairs. Start from initialized weights, change epochs or learning rate, observe the loss and held-out error, and run inference on a new x. This is real TensorFlow.js training, not a simulated animation.

### Mosaic — traditional image processing, not ML

The portrait becomes a 64×64 grid. Each square gets a color-matched image from 374 curated public-domain artworks. The algorithm penalizes reuse and prevents local repetition, then grades tile colors to preserve the overall portrait. The result reports measured reuse and number of distinct artworks.

## Technology and structure

- **TensorFlow.js** 4.22.0: load pretrained models, process tensors, inference and toy model training.
- **JavaScript + HTML Canvas**: crop, process pixels, build mosaics and export PNG files.
- **WASM**: portrait model backend; CPU for the small training example.
- **Static browser application**: no backend, database or hosted inference server.

```
dist/
  index.html          # style transfer and lessons
  lab.js              # tensors, inference, experiment history
  neural.js           # load bundled pretrained model graphs
  train.html / train.js
  mosaic.html         # one-photo mosaic studio
  mosaic.js           # tile search and color grading
  mosaic-credits.json # individual public-domain source records
  models/             # pretrained graph models and license
  vendor/             # TensorFlow.js + WASM and notices
scripts/              # optional build-time collection preparation
LEARNING.md           # practical learning exercises
```

## Why build this?

This is a learning-by-building project. The goal is to understand what happens between uploading an image and receiving a model prediction, not to claim to have trained an advanced image generator. See [LEARNING.md](LEARNING.md) for five experiments to work through: pixels and tensors, inference, strength, performance, and training. Development is AI-assisted and the implementation is open for inspection.

## Credits and license

- [Reiichiro Nakano's arbitrary image stylization project](https://github.com/reiinakano/arbitrary-image-stylization-tfjs) and the underlying Google Magenta work: the pretrained model assets, Apache 2.0. This is an independent educational app inspired by that project; not affiliated with the authors.
- [TensorFlow.js](https://www.tensorflow.org/js) and its WASM backend: Apache 2.0; bundled runtime and model notices are in `dist/vendor/NOTICE.txt` and `dist/models/LICENSE`.
- [Art Institute of Chicago's public-domain collection](https://api.artic.edu/docs/): curated artwork thumbnail sources are recorded in `dist/mosaic-credits.json` and `dist/reference/credits.json`.
- Original application code is licensed under [Apache-2.0](LICENSE). Third-party files retain their applicable notices. The public repository deliberately excludes the separately licensed UI components used in the private owner preview.

## Limitations

This is experimental. It has been tested in a Chromium browser using synthetic images and privately tested with an authorized cartoon headshot; those personal test images are not included. Mobile-device performance, artistic quality across a broad image set, and every browser are not yet verified. Browser memory and setup vary. The tool does not store or send your personal photos, and does not use your photos for model training.
