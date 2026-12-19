# Contraste AA de los tokens

Generado por `node tools/design/contrast.mjs` (falla en CI si un par requerido baja de su mínimo). Texto normal ≥ 4.5:1, texto grande/íconos/foco ≥ 3:1.

## Tema claro

| Par                                                       | Fondo              | Ratio | Mínimo                      | AA  |
| --------------------------------------------------------- | ------------------ | ----- | --------------------------- | --- |
| --text                                                    | --bg               | 15.23 | 4.5                         | ✅  |
| --text                                                    | --surface          | 16.46 | 4.5                         | ✅  |
| --text                                                    | --glass sobre --bg | 16.06 | 4.5                         | ✅  |
| --text                                                    | --surface2         | 14.19 | 4.5                         | ✅  |
| --text-2                                                  | --bg               | 8.57  | 4.5                         | ✅  |
| --text-2                                                  | --surface          | 9.26  | 4.5                         | ✅  |
| --text-2                                                  | --glass sobre --bg | 9.03  | 4.5                         | ✅  |
| --text-2                                                  | --surface2         | 7.98  | 4.5                         | ✅  |
| --muted                                                   | --bg               | 5.18  | 4.5                         | ✅  |
| --muted                                                   | --surface          | 5.60  | 4.5                         | ✅  |
| --muted                                                   | --glass sobre --bg | 5.46  | 4.5                         | ✅  |
| --muted                                                   | --surface2         | 4.83  | 4.5                         | ✅  |
| texto blanco sobre degradado de marca (peor extremo)      | violeta→rosa       | 3.52  | 3 (texto en negrita ≥ 14px) | ✅  |
| --danger                                                  | --surface          | 5.22  | 4.5                         | ✅  |
| acento foto (texto)                                       | --surface          | 4.71  | 4.5                         | ✅  |
| acento vector (texto)                                     | --surface          | 4.67  | 4.5                         | ✅  |
| acento revelado (texto)                                   | --surface          | 4.71  | 4.5                         | ✅  |
| acento video (texto)                                      | --surface          | 4.71  | 4.5                         | ✅  |
| acento motion (texto)                                     | --surface          | 4.64  | 4.5                         | ✅  |
| acento ui (texto)                                         | --surface          | 4.68  | 4.5                         | ✅  |
| acento marca (texto)                                      | --surface          | 4.63  | 4.5                         | ✅  |
| acento contenido (texto)                                  | --surface          | 5.37  | 4.5                         | ✅  |
| tarjeta foto (blanco sobre relleno)                       | acento fuerte      | 4.92  | 4.5                         | ✅  |
| tarjeta vector (blanco sobre relleno)                     | acento fuerte      | 4.87  | 4.5                         | ✅  |
| tarjeta revelado (blanco sobre relleno)                   | acento fuerte      | 4.91  | 4.5                         | ✅  |
| tarjeta video (blanco sobre relleno)                      | acento fuerte      | 4.92  | 4.5                         | ✅  |
| tarjeta motion (blanco sobre relleno)                     | acento fuerte      | 4.84  | 4.5                         | ✅  |
| tarjeta ui (blanco sobre relleno)                         | acento fuerte      | 4.88  | 4.5                         | ✅  |
| tarjeta marca (blanco sobre relleno)                      | acento fuerte      | 4.83  | 4.5                         | ✅  |
| tarjeta contenido (blanco sobre relleno)                  | acento fuerte      | 5.61  | 4.5                         | ✅  |
| tema pastel · foto (texto de acento)                      | --surface          | 4.66  | 4.5                         | ✅  |
| tema pastel · foto (blanco sobre relleno de tarjeta)      | acento fuerte      | 4.86  | 4.5                         | ✅  |
| tema pastel · vector (texto de acento)                    | --surface          | 4.51  | 4.5                         | ✅  |
| tema pastel · vector (blanco sobre relleno de tarjeta)    | acento fuerte      | 4.70  | 4.5                         | ✅  |
| tema pastel · revelado (texto de acento)                  | --surface          | 4.53  | 4.5                         | ✅  |
| tema pastel · revelado (blanco sobre relleno de tarjeta)  | acento fuerte      | 4.73  | 4.5                         | ✅  |
| tema pastel · video (texto de acento)                     | --surface          | 4.55  | 4.5                         | ✅  |
| tema pastel · video (blanco sobre relleno de tarjeta)     | acento fuerte      | 4.75  | 4.5                         | ✅  |
| tema pastel · motion (texto de acento)                    | --surface          | 4.55  | 4.5                         | ✅  |
| tema pastel · motion (blanco sobre relleno de tarjeta)    | acento fuerte      | 4.75  | 4.5                         | ✅  |
| tema pastel · ui (texto de acento)                        | --surface          | 4.51  | 4.5                         | ✅  |
| tema pastel · ui (blanco sobre relleno de tarjeta)        | acento fuerte      | 4.70  | 4.5                         | ✅  |
| tema pastel · marca (texto de acento)                     | --surface          | 4.67  | 4.5                         | ✅  |
| tema pastel · marca (blanco sobre relleno de tarjeta)     | acento fuerte      | 4.87  | 4.5                         | ✅  |
| tema pastel · contenido (texto de acento)                 | --surface          | 4.63  | 4.5                         | ✅  |
| tema pastel · contenido (blanco sobre relleno de tarjeta) | acento fuerte      | 4.83  | 4.5                         | ✅  |
| tema neon · foto (texto de acento)                        | --surface          | 4.55  | 4.5                         | ✅  |
| tema neon · foto (blanco sobre relleno de tarjeta)        | acento fuerte      | 4.75  | 4.5                         | ✅  |
| tema neon · vector (texto de acento)                      | --surface          | 4.60  | 4.5                         | ✅  |
| tema neon · vector (blanco sobre relleno de tarjeta)      | acento fuerte      | 4.80  | 4.5                         | ✅  |
| tema neon · revelado (texto de acento)                    | --surface          | 4.58  | 4.5                         | ✅  |
| tema neon · revelado (blanco sobre relleno de tarjeta)    | acento fuerte      | 4.78  | 4.5                         | ✅  |
| tema neon · video (texto de acento)                       | --surface          | 4.55  | 4.5                         | ✅  |
| tema neon · video (blanco sobre relleno de tarjeta)       | acento fuerte      | 4.75  | 4.5                         | ✅  |
| tema neon · motion (texto de acento)                      | --surface          | 4.53  | 4.5                         | ✅  |
| tema neon · motion (blanco sobre relleno de tarjeta)      | acento fuerte      | 4.73  | 4.5                         | ✅  |
| tema neon · ui (texto de acento)                          | --surface          | 4.51  | 4.5                         | ✅  |
| tema neon · ui (blanco sobre relleno de tarjeta)          | acento fuerte      | 4.71  | 4.5                         | ✅  |
| tema neon · marca (texto de acento)                       | --surface          | 4.73  | 4.5                         | ✅  |
| tema neon · marca (blanco sobre relleno de tarjeta)       | acento fuerte      | 4.93  | 4.5                         | ✅  |
| tema neon · contenido (texto de acento)                   | --surface          | 4.61  | 4.5                         | ✅  |
| tema neon · contenido (blanco sobre relleno de tarjeta)   | acento fuerte      | 4.81  | 4.5                         | ✅  |

## Tema oscuro

| Par                                                  | Fondo              | Ratio | Mínimo                      | AA  |
| ---------------------------------------------------- | ------------------ | ----- | --------------------------- | --- |
| --text                                               | --bg               | 16.20 | 4.5                         | ✅  |
| --text                                               | --surface          | 14.55 | 4.5                         | ✅  |
| --text                                               | --glass sobre --bg | 14.74 | 4.5                         | ✅  |
| --text                                               | --surface2         | 12.73 | 4.5                         | ✅  |
| --text-2                                             | --bg               | 11.01 | 4.5                         | ✅  |
| --text-2                                             | --surface          | 9.89  | 4.5                         | ✅  |
| --text-2                                             | --glass sobre --bg | 10.02 | 4.5                         | ✅  |
| --text-2                                             | --surface2         | 8.65  | 4.5                         | ✅  |
| --muted                                              | --bg               | 6.46  | 4.5                         | ✅  |
| --muted                                              | --surface          | 5.80  | 4.5                         | ✅  |
| --muted                                              | --glass sobre --bg | 5.88  | 4.5                         | ✅  |
| --muted                                              | --surface2         | 5.08  | 4.5                         | ✅  |
| texto blanco sobre degradado de marca (peor extremo) | violeta→rosa       | 3.52  | 3 (texto en negrita ≥ 14px) | ✅  |
| --danger                                             | --surface          | 6.73  | 4.5                         | ✅  |
| acento foto (texto)                                  | --surface          | 4.68  | 4.5                         | ✅  |
| acento vector (texto)                                | --surface          | 6.90  | 4.5                         | ✅  |
| acento revelado (texto)                              | --surface          | 5.71  | 4.5                         | ✅  |
| acento video (texto)                                 | --surface          | 4.74  | 4.5                         | ✅  |
| acento motion (texto)                                | --surface          | 4.72  | 4.5                         | ✅  |
| acento ui (texto)                                    | --surface          | 6.34  | 4.5                         | ✅  |
| acento marca (texto)                                 | --surface          | 5.53  | 4.5                         | ✅  |
| acento contenido (texto)                             | --surface          | 5.57  | 4.5                         | ✅  |
| acento home (texto)                                  | --surface          | 6.13  | 4.5                         | ✅  |
| tarjeta foto (blanco sobre relleno)                  | acento fuerte      | 4.92  | 4.5                         | ✅  |
| tarjeta vector (blanco sobre relleno)                | acento fuerte      | 4.87  | 4.5                         | ✅  |
| tarjeta revelado (blanco sobre relleno)              | acento fuerte      | 4.91  | 4.5                         | ✅  |
| tarjeta video (blanco sobre relleno)                 | acento fuerte      | 4.92  | 4.5                         | ✅  |
| tarjeta motion (blanco sobre relleno)                | acento fuerte      | 4.84  | 4.5                         | ✅  |
| tarjeta ui (blanco sobre relleno)                    | acento fuerte      | 4.88  | 4.5                         | ✅  |
| tarjeta marca (blanco sobre relleno)                 | acento fuerte      | 4.83  | 4.5                         | ✅  |
| tarjeta contenido (blanco sobre relleno)             | acento fuerte      | 5.61  | 4.5                         | ✅  |
| tema pastel · foto (texto de acento)                 | --surface          | 6.90  | 4.5                         | ✅  |
| tema pastel · vector (texto de acento)               | --surface          | 9.44  | 4.5                         | ✅  |
| tema pastel · revelado (texto de acento)             | --surface          | 10.67 | 4.5                         | ✅  |
| tema pastel · video (texto de acento)                | --surface          | 6.03  | 4.5                         | ✅  |
| tema pastel · motion (texto de acento)               | --surface          | 6.59  | 4.5                         | ✅  |
| tema pastel · ui (texto de acento)                   | --surface          | 10.36 | 4.5                         | ✅  |
| tema pastel · marca (texto de acento)                | --surface          | 8.14  | 4.5                         | ✅  |
| tema pastel · contenido (texto de acento)            | --surface          | 6.38  | 4.5                         | ✅  |
| tema neon · foto (texto de acento)                   | --surface          | 5.12  | 4.5                         | ✅  |
| tema neon · vector (texto de acento)                 | --surface          | 9.74  | 4.5                         | ✅  |
| tema neon · revelado (texto de acento)               | --surface          | 13.34 | 4.5                         | ✅  |
| tema neon · video (texto de acento)                  | --surface          | 5.11  | 4.5                         | ✅  |
| tema neon · motion (texto de acento)                 | --surface          | 5.13  | 4.5                         | ✅  |
| tema neon · ui (texto de acento)                     | --surface          | 12.67 | 4.5                         | ✅  |
| tema neon · marca (texto de acento)                  | --surface          | 7.21  | 4.5                         | ✅  |
| tema neon · contenido (texto de acento)              | --surface          | 5.01  | 4.5                         | ✅  |
