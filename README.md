# SyncModules slides

reveal.js deck explaining SyncModules ( modules, views, GUIs ), the server and peer-to-peer setups, creating a module and the ObjectModule family. Same model and theme as the Holocube deck. Static files only.

## Launch

Serve the **workspace root** ( the live demo imports `../SyncModules/index.js` ):

```
npx serve .
```

then open `http://localhost:3000/slides/`. Opening `index.html` from the file system does not work ( ES modules need http ). reveal.js is loaded from jsDelivr ( pinned 5.1.0 ).

Keys: arrows / space, **S** speaker notes, **O** overview, **F** fullscreen.

## Files

| File | Role |
|---|---|
| `index.html` | slides, one `<section>` each, notes in `<aside class="notes">` |
| `theme.css` | Holocube theme; module = grey, view = blue, GUI = green, network = orange, controls = red |
| `scenes/module-demo.js` | slide 3: one real `ScalarModule`, GUI listening, controls and a controller calling it, commands in and out |
| `scenes/sequence.js` | slide 8: life cycle played phase by phase ( reveal fragments ), ▶ play all |
| `scenes/sync-demo.js` | live demo ( slide 13 ): peers with real `ModulesRegistry`s, through a relay with its own copy or peer to peer, late joiner |

## Placeholders

Author, affiliation, event ( slide 1 ), contact and repositories ( last slide ).

Slides 15 ( distributed computation ) and 16 ( master client, in progress ) animate with SVG `animateMotion`, no script.
