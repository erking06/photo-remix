# Portrait Remix

**A portrait toolkit and a practical way to learn machine learning.**

Choose a photo and turn it into artwork or a mosaic made from thousands of tiny pictures. Everything happens in your browser, on your own device.

I'm building this as a hands-on learning project. The goal is to understand how machine learning works by making something useful, not simply calling an AI service.

> **Work in progress.** The demo and repository are private while I test the results. I plan to release the source openly when the project is ready.

## What can you do?

- **Graphic avatars:** Comic and Pixel. TensorFlow.js calculates colors, smoothing, and edges. A pretrained MediaPipe person segmentation model helps isolate the subject for the graphic background when confidence is high. The graphic finishes are deterministic image processing. Comic renders at 1024px; Pixel uses a fine 160 × 160 grid.
- **Custom AI style transfer:** use pretrained models to give a portrait the appearance of a reference image.
- **Mosaic:** rebuild a portrait from 4,096 miniature artworks.
- **Learn:** see how an image becomes numbers and explore what a machine-learning model does.
- **Train a model:** watch a tiny model learn a simple pattern from examples.

## How does it work?

### Style transfer (machine learning)

Imagine showing a painter a photo of you and a painting, then asking the painter to redraw your photo using the painting's colors and textures.

1. You choose a portrait and a reference image.
2. The computer converts both pictures into numbers so it can work with them. These organized groups of numbers are called **tensors**.
3. One existing machine-learning model examines the reference and summarizes its visual style using 100 numbers. A second model uses that summary to transform your portrait.
4. You choose how strong the style should be and download the result.

The models have already learned visual patterns from other images. Using a trained model on a new picture is called **inference**. Portrait Remix uses existing models, rather than training its own portrait generator.

### Mosaic (not machine learning)

Think of a giant picture made out of tiny photographs.

1. The app divides your portrait into 4,096 small squares.
2. For each square, it finds an artwork from a collection of 374 public-domain images with similar colors.
3. It places those artworks together, balances repeated images, and adjusts the colors so the larger picture resembles your portrait.

This uses ordinary image-processing rules. It doesn't need a trained AI model.

### Training lab (how a model learns)

In the training lab, you can give a small model examples of a simple math pattern. It starts with imperfect guesses, measures how wrong they are, and adjusts itself to improve.

That's **training**. After training, the model can make a prediction on a number it has never seen before. This exercise helps explain the difference between teaching a model and using one.

## What did I build this with?

| Technology | What it does |
| --- | --- |
| [TensorFlow.js](https://www.tensorflow.org/js) | An open-source library for running and training machine-learning models in a browser. |
| JavaScript | Connects the controls, images and models together. |
| HTML Canvas | Lets the browser edit pictures, build the mosaic and export images. |
| WebAssembly (WASM) | Helps run the model's calculations efficiently on your device. |

TensorFlow.js is the main technology I'm learning. It is a tool for working with models, not an AI model itself.

## How do you use it?

**Regular users:** open the website in a browser, upload one photo, select Comic, Pixel, or Mosaic, and download the result. Switch looks without uploading again. The FAQ contains all technical explanations and optional learning activities. No Terminal, API key, subscription or software installation is needed. A public web demo is planned once testing is complete.

<details>
<summary><strong>For developers: run the source code on your own computer</strong></summary>

You need Git and Python 3. Open Terminal and run these three commands:

```bash
git clone https://github.com/erking06/portrait-remix.git
cd portrait-remix
python3 -m http.server 8000 --directory dist
```

Then open [localhost:8000](http://localhost:8000) in your browser. The small local server delivers the model files to the browser; the photo is still processed on your own device. No npm install or paid API is required. Repository access is required while it is private.

</details>

## Why is it experimental?

Not every photograph or style reference will produce attractive results. The neural model processes images at 256 or 384 pixels, then enlarges the downloaded image to 1024 pixels. Devices vary in speed, and mobile compatibility still needs more testing.

Your photos remain in your browser's memory and are not used to train a model. The app downloads its code, models and artwork files to your device so it can do the work locally.

## Learn alongside the project

The [learning guide](LEARNING.md) contains five small experiments covering images as numbers, inference, style strength, measuring performance, and training a model. Development is AI-assisted; the point is to work through the concepts and understand the code personally.

## Credits and license

- The pretrained style-transfer models come from [Reiichiro Nakano's open-source project](https://github.com/reiinakano/arbitrary-image-stylization-tfjs), based on Google Magenta research. This project is independent and does not claim to have trained those models.
- [TensorFlow.js](https://www.tensorflow.org/js) and the models are licensed under Apache 2.0. See [model notices](dist/vendor/NOTICE.txt).
- The MediaPipe Selfie Segmentation model is licensed under Apache 2.0; see [model notice](dist/avatar-models/NOTICE.txt).
- The mosaic includes verified public-domain artworks from the [Art Institute of Chicago](https://api.artic.edu/docs/). See [individual sources](dist/mosaic-credits.json).
- Original application code is licensed under [Apache-2.0](LICENSE). Separately licensed private-preview UI components and personal test images are not included in this repository.

All example previews and Try example use the same original abstract planet illustration, with no human or demographic depiction. The previews are actual renders of the three looks.
