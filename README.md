# Orbita

Orbita is a turn-based space duel for two players. Aim around moving planets, use a black hole to bend your shot, or hit a planet and let the fragments finish the job. Play on one screen or invite a friend by link. The game interface is in Russian.

Inspired by [Slingshot](https://github.com/ryanakca/slingshot), originally created by Jonathan Musther and Bart Mak.

## Run locally

With Node.js 22, run this command from the repository root. No build or package installation is needed.

```sh
node server/orbita-server.cjs
```

Open [Orbita](http://127.0.0.1:8080/orbita/) in your browser. Use **← / →** to aim, **↑ / ↓** to adjust power, and **Space** to fire. On a touchscreen, drag to aim and set power, then tap **Выстрел** (Fire).

To play on separate devices, expose the server through an HTTPS reverse proxy. Choose **С другом** (Play with a friend), create a room, and share the invitation link. Use `PORT` to change the local port and `ORBITA_STATE_DIR` to choose where the server saves rooms.

Run the tests with `node --test tests/orbita-*.cjs`.

## License and orbit data

Orbita’s original code, artwork, and documentation are available under the [MIT License](LICENSE).

The [scientific orbit records](www/orbita/catalog.js) are excluded from the MIT license. Orbita’s [importer](tools/import-orbita-catalog.py) filters and repacks numerical tables from [Li, Li & Liao](https://arxiv.org/abs/2007.10184) and [Liao, Li & Yang](https://doi.org/10.1016/j.newast.2022.101850). It also uses supplementary tables from [Xiaoming Li & Shijun Liao’s study](https://doi.org/10.21203/rs.3.rs-55711/v1), published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
