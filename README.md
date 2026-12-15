# SyncModules slides

reveal.js deck explaining SyncModules ( modules, views, GUIs ), the server and peer-to-peer setups, creating a module and the ObjectModule family. Same model and theme as the Holocube deck. Static files only.

## Launch

Clone with the submodules: `SyncModules` ( imported by the live demos ) and `SyncModules_Monitor` ( imported by the monitor demos, with its own submodules and three.js ):

```
git clone --recurse-submodules git@github.com:paulviville/SyncModules_Slides.git
```

( or `git submodule update --init --recursive` in an existing clone ), then serve this folder:

```
npx serve .
```

and open `http://localhost:3000/`. Opening `index.html` from the file system does not work ( ES modules need http ). reveal.js is loaded from jsDelivr ( pinned 5.1.0 ).

To update the submodule: cd into `SyncModules`, `git fetch ../../SyncModules refactor`, `git checkout FETCH_HEAD`, then `git add SyncModules`. Same for `SyncModules_Monitor`, followed by `git submodule update --init` inside it.

Keys: arrows / space, **S** speaker notes, **O** overview, **F** fullscreen.

## Files

| File | Role |
|---|---|
| `index.html` | slides, one `<section>` each, notes in `<aside class="notes">` |
| `theme.css` | Holocube theme; module = grey, view = blue, GUI = green, network = orange, controls = red |
| `scenes/module-demo.js` | slide 3: one real `ScalarModule`, GUI listening, controls and a controller calling it, commands in and out |
| `scenes/sequence.js` | slide 8: life cycle played phase by phase ( reveal fragments ), ▶ play all |
| `scenes/sync-demo.js` | live demo ( slide 13 ): peers with real `ModulesRegistry`s, through a relay with its own copy or peer to peer, late joiner |
| `scenes/monitor-demo.js` | slides 24 and 25: the real `MonitorController` ( overview, grid, follow ), `ModulesLogger` and `ModulesReplayer` ( 5 s recorded, replayed at 0.5x ) |
| benchmark slides ( between `<!-- bench:start -->` and `<!-- bench:end -->` ) | codec size and CPU, LAN end to end and server stress at 35 / 50 / 64 Hz; generated, do not edit: `node slides.js <path to this index.html>` in `SyncModules_Bench` |
| `scenes/monitor-session.js` | the false session they watch: avatar with a head camera, orbiting cameras, primitives |

## Placeholders

Author, affiliation, event ( slide 1 ), contact and repositories ( last slide ).

Slides 15 ( distributed computation ) and 16 ( master client, in progress ) animate with SVG `animateMotion`, no script.
