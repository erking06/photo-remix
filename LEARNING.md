# Learn TensorFlow.js by building Portrait Remix

This is a small local-browser ML project. The two portrait graph models were pretrained by the authors of the open-source arbitrary-image-stylization-tfjs project. We are not claiming we trained those models. The separate training lesson trains a new one-neuron model on synthetic data. Mosaic is classical image processing, not ML.

## Milestones to work through personally

1. **Pixels and tensors.** Upload a portrait with no sensitive content. Click different pixels, compare the RGB values with the normalized values, and explain what the leading 1 and the three channels mean in `[1, 384, 384, 3]`. Change input resolution; identify what changed in the dimensions. Find the four preprocessing operations in `dist/lab.js`.
2. **Inference with existing weights.** Apply a reference. Find `loadNeuralModels()` in `dist/neural.js`, then find each graph prediction in `dist/lab.js`. The first graph converts a reference into a 100-number style representation; the second graph transforms the image using it. Explain why model weights do not change during inference.
3. **Style transfer and finishing.** Change only style strength from 20% to 100%. The interpolation blends the reference-style and content-style representations; the optional separate finishing step blends in 33% of source pixel values and retains connected near-white background. Disable finishing to inspect raw neural output. Compare visual results; style transfer is not a text-to-image diffusion model and cannot reliably invent or redraw arbitrary scenes.
4. **Experiment.** Keep the image, reference, strength, and finishing fixed. Compare 256- and 384-pixel inference. Export the real run history. Report latency, TFJS logical live tensor bytes at measurement (not physical RAM or peak memory), and mean absolute RGB difference (not an aesthetic-quality score). Note device/backend and warm versus cold runs. Export resolution is 1024px, not native model resolution.
5. **Training.** Open `train.html` and train a single dense neuron using the supplied synthetic examples. Compare 5 and 40 epochs at 0.1 learning rate; observe loss, learned weight and bias, and held-out mean absolute error. Test unseen inputs. Repeat at 0.01. Explain what the loss and optimizer do. This is actual model training from initialized weights, unlike the pretrained portrait models.

## Independently explain the project
- Which operations are traditional image processing? Cropping, resizing, alignment, color normalization, finishing, PNG export, and the mosaic tile matcher.
- Which operations use learned parameters? The two pretrained graph predictions and the separate toy model's forward pass.
- Where does training happen? Only the separate training lab, using TensorFlow.js CPU backend. Our model's training examples are synthetic and no user portrait is used as training data.
- What remains to verify? Real-user performance on Mac/iOS/Android and browser-specific behavior, broader varied photo inputs, accessibility and public-source license review. The browser's static-host traffic fetches code, model weights and reference assets, not an uploaded portrait.

## Source
- TensorFlow.js: https://www.tensorflow.org/js/guide
- Pretrained arbitrary style transfer: https://github.com/reiinakano/arbitrary-image-stylization-tfjs
- Artifact/source notices: dist/vendor/NOTICE.txt, dist/models/LICENSE, dist/reference/credits.json, dist/mosaic-credits.json

## Bonus: headshot editor
Open headshot.html and try a clear portrait you own. **Face detection** finds where the face appears; it does not identify the person. **Person segmentation** marks which pixels belong to the person so the browser can preserve those pixels and replace the background. Inspect the before/after and try another background. Write down where the model does well and where it fails (hair, lighting, clutter). This is a practical example of using pretrained computer vision models for inference, then ordinary image processing for the final composition.
