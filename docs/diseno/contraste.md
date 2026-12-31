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
| --muted                                                   | --bg               | 7.29  | 4.5                         | ✅  |
| --muted                                                   | --surface          | 7.88  | 4.5                         | ✅  |
| --muted                                                   | --glass sobre --bg | 7.69  | 4.5                         | ✅  |
| --muted                                                   | --surface2         | 6.79  | 4.5                         | ✅  |
| --text sobre menú teñido · foto                           | --glass-strong-t   | 15.02 | 4.5                         | ✅  |
| --text sobre panel teñido · foto                          | --glass-panel-t    | 15.07 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · foto                         | --glass-strong-t   | 8.45  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · foto                        | --glass-panel-t    | 8.48  | 4.5                         | ✅  |
| --muted sobre menú teñido · foto                          | --glass-strong-t   | 7.19  | 4.5                         | ✅  |
| --muted sobre panel teñido · foto                         | --glass-panel-t    | 7.21  | 4.5                         | ✅  |
| modo activo del rail · foto (texto de acento)             | --rail-active      | 4.88  | 4.5                         | ✅  |
| --text sobre menú teñido · dibujo                         | --glass-strong-t   | 15.08 | 4.5                         | ✅  |
| --text sobre panel teñido · dibujo                        | --glass-panel-t    | 15.16 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · dibujo                       | --glass-strong-t   | 8.48  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · dibujo                      | --glass-panel-t    | 8.53  | 4.5                         | ✅  |
| --muted sobre menú teñido · dibujo                        | --glass-strong-t   | 7.22  | 4.5                         | ✅  |
| --muted sobre panel teñido · dibujo                       | --glass-panel-t    | 7.25  | 4.5                         | ✅  |
| modo activo del rail · dibujo (texto de acento)           | --rail-active      | 5.33  | 4.5                         | ✅  |
| --text sobre menú teñido · vector                         | --glass-strong-t   | 15.32 | 4.5                         | ✅  |
| --text sobre panel teñido · vector                        | --glass-panel-t    | 15.28 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · vector                       | --glass-strong-t   | 8.62  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · vector                      | --glass-panel-t    | 8.60  | 4.5                         | ✅  |
| --muted sobre menú teñido · vector                        | --glass-strong-t   | 7.33  | 4.5                         | ✅  |
| --muted sobre panel teñido · vector                       | --glass-panel-t    | 7.31  | 4.5                         | ✅  |
| modo activo del rail · vector (texto de acento)           | --rail-active      | 4.84  | 4.5                         | ✅  |
| --text sobre menú teñido · revelado                       | --glass-strong-t   | 15.18 | 4.5                         | ✅  |
| --text sobre panel teñido · revelado                      | --glass-panel-t    | 15.14 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · revelado                     | --glass-strong-t   | 8.54  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · revelado                    | --glass-panel-t    | 8.52  | 4.5                         | ✅  |
| --muted sobre menú teñido · revelado                      | --glass-strong-t   | 7.27  | 4.5                         | ✅  |
| --muted sobre panel teñido · revelado                     | --glass-panel-t    | 7.25  | 4.5                         | ✅  |
| modo activo del rail · revelado (texto de acento)         | --rail-active      | 4.87  | 4.5                         | ✅  |
| --text sobre menú teñido · video                          | --glass-strong-t   | 14.95 | 4.5                         | ✅  |
| --text sobre panel teñido · video                         | --glass-panel-t    | 15.02 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · video                        | --glass-strong-t   | 8.41  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · video                       | --glass-panel-t    | 8.45  | 4.5                         | ✅  |
| --muted sobre menú teñido · video                         | --glass-strong-t   | 7.15  | 4.5                         | ✅  |
| --muted sobre panel teñido · video                        | --glass-panel-t    | 7.19  | 4.5                         | ✅  |
| modo activo del rail · video (texto de acento)            | --rail-active      | 4.88  | 4.5                         | ✅  |
| --text sobre menú teñido · motion                         | --glass-strong-t   | 14.94 | 4.5                         | ✅  |
| --text sobre panel teñido · motion                        | --glass-panel-t    | 14.97 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · motion                       | --glass-strong-t   | 8.40  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · motion                      | --glass-panel-t    | 8.42  | 4.5                         | ✅  |
| --muted sobre menú teñido · motion                        | --glass-strong-t   | 7.15  | 4.5                         | ✅  |
| --muted sobre panel teñido · motion                       | --glass-panel-t    | 7.17  | 4.5                         | ✅  |
| modo activo del rail · motion (texto de acento)           | --rail-active      | 4.80  | 4.5                         | ✅  |
| --text sobre menú teñido · ui                             | --glass-strong-t   | 15.26 | 4.5                         | ✅  |
| --text sobre panel teñido · ui                            | --glass-panel-t    | 15.22 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · ui                           | --glass-strong-t   | 8.58  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · ui                          | --glass-panel-t    | 8.56  | 4.5                         | ✅  |
| --muted sobre menú teñido · ui                            | --glass-strong-t   | 7.30  | 4.5                         | ✅  |
| --muted sobre panel teñido · ui                           | --glass-panel-t    | 7.29  | 4.5                         | ✅  |
| modo activo del rail · ui (texto de acento)               | --rail-active      | 4.84  | 4.5                         | ✅  |
| --text sobre menú teñido · marca                          | --glass-strong-t   | 15.14 | 4.5                         | ✅  |
| --text sobre panel teñido · marca                         | --glass-panel-t    | 15.13 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · marca                        | --glass-strong-t   | 8.52  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · marca                       | --glass-panel-t    | 8.51  | 4.5                         | ✅  |
| --muted sobre menú teñido · marca                         | --glass-strong-t   | 7.25  | 4.5                         | ✅  |
| --muted sobre panel teñido · marca                        | --glass-panel-t    | 7.24  | 4.5                         | ✅  |
| modo activo del rail · marca (texto de acento)            | --rail-active      | 4.79  | 4.5                         | ✅  |
| --text sobre menú teñido · contenido                      | --glass-strong-t   | 14.89 | 4.5                         | ✅  |
| --text sobre panel teñido · contenido                     | --glass-panel-t    | 15.03 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · contenido                    | --glass-strong-t   | 8.38  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · contenido                   | --glass-panel-t    | 8.46  | 4.5                         | ✅  |
| --muted sobre menú teñido · contenido                     | --glass-strong-t   | 7.13  | 4.5                         | ✅  |
| --muted sobre panel teñido · contenido                    | --glass-panel-t    | 7.19  | 4.5                         | ✅  |
| modo activo del rail · contenido (texto de acento)        | --rail-active      | 5.56  | 4.5                         | ✅  |
| texto blanco sobre degradado de marca (peor extremo)      | violeta→rosa       | 3.52  | 3 (texto en negrita ≥ 14px) | ✅  |
| --danger                                                  | --surface          | 5.22  | 4.5                         | ✅  |
| acento foto (texto)                                       | --surface          | 4.71  | 4.5                         | ✅  |
| acento dibujo (texto)                                     | --surface          | 5.15  | 4.5                         | ✅  |
| acento vector (texto)                                     | --surface          | 4.67  | 4.5                         | ✅  |
| acento revelado (texto)                                   | --surface          | 4.71  | 4.5                         | ✅  |
| acento video (texto)                                      | --surface          | 4.71  | 4.5                         | ✅  |
| acento motion (texto)                                     | --surface          | 4.64  | 4.5                         | ✅  |
| acento ui (texto)                                         | --surface          | 4.68  | 4.5                         | ✅  |
| acento marca (texto)                                      | --surface          | 4.63  | 4.5                         | ✅  |
| acento contenido (texto)                                  | --surface          | 5.37  | 4.5                         | ✅  |
| tarjeta foto (blanco sobre relleno)                       | acento fuerte      | 4.92  | 4.5                         | ✅  |
| tarjeta dibujo (blanco sobre relleno)                     | acento fuerte      | 5.37  | 4.5                         | ✅  |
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
| --muted                                              | --bg               | 8.21  | 4.5                         | ✅  |
| --muted                                              | --surface          | 7.37  | 4.5                         | ✅  |
| --muted                                              | --glass sobre --bg | 7.47  | 4.5                         | ✅  |
| --muted                                              | --surface2         | 6.45  | 4.5                         | ✅  |
| --text sobre menú teñido · foto                      | --glass-strong-t   | 12.11 | 4.5                         | ✅  |
| --text sobre panel teñido · foto                     | --glass-panel-t    | 13.46 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · foto                    | --glass-strong-t   | 8.23  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · foto                   | --glass-panel-t    | 9.15  | 4.5                         | ✅  |
| --muted sobre menú teñido · foto                     | --glass-strong-t   | 6.13  | 4.5                         | ✅  |
| --muted sobre panel teñido · foto                    | --glass-panel-t    | 6.82  | 4.5                         | ✅  |
| modo activo del rail · foto (nombre en --text)       | --rail-active      | 11.18 | 4.5                         | ✅  |
| modo activo del rail · foto (ícono de acento)        | --rail-active      | 3.59  | 3                           | ✅  |
| --text sobre menú teñido · dibujo                    | --glass-strong-t   | 11.93 | 4.5                         | ✅  |
| --text sobre panel teñido · dibujo                   | --glass-panel-t    | 13.37 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · dibujo                  | --glass-strong-t   | 8.11  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · dibujo                 | --glass-panel-t    | 9.09  | 4.5                         | ✅  |
| --muted sobre menú teñido · dibujo                   | --glass-strong-t   | 6.04  | 4.5                         | ✅  |
| --muted sobre panel teñido · dibujo                  | --glass-panel-t    | 6.77  | 4.5                         | ✅  |
| modo activo del rail · dibujo (nombre en --text)     | --rail-active      | 10.83 | 4.5                         | ✅  |
| modo activo del rail · dibujo (ícono de acento)      | --rail-active      | 4.97  | 3                           | ✅  |
| --text sobre menú teñido · vector                    | --glass-strong-t   | 11.52 | 4.5                         | ✅  |
| --text sobre panel teñido · vector                   | --glass-panel-t    | 12.99 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · vector                  | --glass-strong-t   | 7.83  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · vector                 | --glass-panel-t    | 8.83  | 4.5                         | ✅  |
| --muted sobre menú teñido · vector                   | --glass-strong-t   | 5.83  | 4.5                         | ✅  |
| --muted sobre panel teñido · vector                  | --glass-panel-t    | 6.58  | 4.5                         | ✅  |
| modo activo del rail · vector (nombre en --text)     | --rail-active      | 10.18 | 4.5                         | ✅  |
| modo activo del rail · vector (ícono de acento)      | --rail-active      | 4.83  | 3                           | ✅  |
| --text sobre menú teñido · revelado                  | --glass-strong-t   | 11.88 | 4.5                         | ✅  |
| --text sobre panel teñido · revelado                 | --glass-panel-t    | 13.26 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · revelado                | --glass-strong-t   | 8.08  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · revelado               | --glass-panel-t    | 9.02  | 4.5                         | ✅  |
| --muted sobre menú teñido · revelado                 | --glass-strong-t   | 6.02  | 4.5                         | ✅  |
| --muted sobre panel teñido · revelado                | --glass-panel-t    | 6.72  | 4.5                         | ✅  |
| modo activo del rail · revelado (nombre en --text)   | --rail-active      | 10.80 | 4.5                         | ✅  |
| modo activo del rail · revelado (ícono de acento)    | --rail-active      | 4.24  | 3                           | ✅  |
| --text sobre menú teñido · video                     | --glass-strong-t   | 12.20 | 4.5                         | ✅  |
| --text sobre panel teñido · video                    | --glass-panel-t    | 13.44 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · video                   | --glass-strong-t   | 8.29  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · video                  | --glass-panel-t    | 9.14  | 4.5                         | ✅  |
| --muted sobre menú teñido · video                    | --glass-strong-t   | 6.18  | 4.5                         | ✅  |
| --muted sobre panel teñido · video                   | --glass-panel-t    | 6.81  | 4.5                         | ✅  |
| modo activo del rail · video (nombre en --text)      | --rail-active      | 11.27 | 4.5                         | ✅  |
| modo activo del rail · video (ícono de acento)       | --rail-active      | 3.67  | 3                           | ✅  |
| --text sobre menú teñido · motion                    | --glass-strong-t   | 12.21 | 4.5                         | ✅  |
| --text sobre panel teñido · motion                   | --glass-panel-t    | 13.47 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · motion                  | --glass-strong-t   | 8.30  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · motion                 | --glass-panel-t    | 9.16  | 4.5                         | ✅  |
| --muted sobre menú teñido · motion                   | --glass-strong-t   | 6.18  | 4.5                         | ✅  |
| --muted sobre panel teñido · motion                  | --glass-panel-t    | 6.82  | 4.5                         | ✅  |
| modo activo del rail · motion (nombre en --text)     | --rail-active      | 11.23 | 4.5                         | ✅  |
| modo activo del rail · motion (ícono de acento)      | --rail-active      | 3.64  | 3                           | ✅  |
| --text sobre menú teñido · ui                        | --glass-strong-t   | 11.76 | 4.5                         | ✅  |
| --text sobre panel teñido · ui                       | --glass-panel-t    | 13.15 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · ui                      | --glass-strong-t   | 8.00  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · ui                     | --glass-panel-t    | 8.94  | 4.5                         | ✅  |
| --muted sobre menú teñido · ui                       | --glass-strong-t   | 5.96  | 4.5                         | ✅  |
| --muted sobre panel teñido · ui                      | --glass-panel-t    | 6.66  | 4.5                         | ✅  |
| modo activo del rail · ui (nombre en --text)         | --rail-active      | 10.49 | 4.5                         | ✅  |
| modo activo del rail · ui (ícono de acento)          | --rail-active      | 4.57  | 3                           | ✅  |
| --text sobre menú teñido · marca                     | --glass-strong-t   | 11.95 | 4.5                         | ✅  |
| --text sobre panel teñido · marca                    | --glass-panel-t    | 13.28 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · marca                   | --glass-strong-t   | 8.12  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · marca                  | --glass-panel-t    | 9.03  | 4.5                         | ✅  |
| --muted sobre menú teñido · marca                    | --glass-strong-t   | 6.05  | 4.5                         | ✅  |
| --muted sobre panel teñido · marca                   | --glass-panel-t    | 6.73  | 4.5                         | ✅  |
| modo activo del rail · marca (nombre en --text)      | --rail-active      | 10.76 | 4.5                         | ✅  |
| modo activo del rail · marca (ícono de acento)       | --rail-active      | 4.09  | 3                           | ✅  |
| --text sobre menú teñido · contenido                 | --glass-strong-t   | 12.28 | 4.5                         | ✅  |
| --text sobre panel teñido · contenido                | --glass-panel-t    | 13.51 | 4.5                         | ✅  |
| --text-2 sobre menú teñido · contenido               | --glass-strong-t   | 8.35  | 4.5                         | ✅  |
| --text-2 sobre panel teñido · contenido              | --glass-panel-t    | 9.19  | 4.5                         | ✅  |
| --muted sobre menú teñido · contenido                | --glass-strong-t   | 6.22  | 4.5                         | ✅  |
| --muted sobre panel teñido · contenido               | --glass-panel-t    | 6.84  | 4.5                         | ✅  |
| modo activo del rail · contenido (nombre en --text)  | --rail-active      | 11.34 | 4.5                         | ✅  |
| modo activo del rail · contenido (ícono de acento)   | --rail-active      | 4.34  | 3                           | ✅  |
| texto blanco sobre degradado de marca (peor extremo) | violeta→rosa       | 3.52  | 3 (texto en negrita ≥ 14px) | ✅  |
| --danger                                             | --surface          | 6.73  | 4.5                         | ✅  |
| acento foto (texto)                                  | --surface          | 4.68  | 4.5                         | ✅  |
| acento dibujo (texto)                                | --surface          | 6.67  | 4.5                         | ✅  |
| acento vector (texto)                                | --surface          | 6.90  | 4.5                         | ✅  |
| acento revelado (texto)                              | --surface          | 5.71  | 4.5                         | ✅  |
| acento video (texto)                                 | --surface          | 4.74  | 4.5                         | ✅  |
| acento motion (texto)                                | --surface          | 4.72  | 4.5                         | ✅  |
| acento ui (texto)                                    | --surface          | 6.34  | 4.5                         | ✅  |
| acento marca (texto)                                 | --surface          | 5.53  | 4.5                         | ✅  |
| acento contenido (texto)                             | --surface          | 5.57  | 4.5                         | ✅  |
| acento home (texto)                                  | --surface          | 6.13  | 4.5                         | ✅  |
| tarjeta foto (blanco sobre relleno)                  | acento fuerte      | 4.92  | 4.5                         | ✅  |
| tarjeta dibujo (blanco sobre relleno)                | acento fuerte      | 5.37  | 4.5                         | ✅  |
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

## Alto contraste, tema claro

| Par                                        | Fondo         | Ratio | Mínimo |     |
| ------------------------------------------ | ------------- | ----- | ------ | --- |
| --text                                     | --bg          | 21.00 | 7      | ✅  |
| --text-2                                   | --bg          | 18.88 | 7      | ✅  |
| --muted                                    | --bg          | 15.91 | 7      | ✅  |
| --border-strong                            | --bg          | 21.00 | 3      | ✅  |
| --text                                     | --surface     | 21.00 | 7      | ✅  |
| --text-2                                   | --surface     | 18.88 | 7      | ✅  |
| --muted                                    | --surface     | 15.91 | 7      | ✅  |
| --border-strong                            | --surface     | 21.00 | 3      | ✅  |
| --text                                     | --surface2    | 18.26 | 7      | ✅  |
| --text-2                                   | --surface2    | 16.42 | 7      | ✅  |
| --muted                                    | --surface2    | 13.84 | 7      | ✅  |
| --border-strong                            | --surface2    | 18.26 | 3      | ✅  |
| --danger                                   | --surface     | 8.17  | 7      | ✅  |
| clasico · foto (blanco sobre relleno)      | acento fuerte | 9.05  | 7      | ✅  |
| clasico · foto (texto de acento)           | --surface     | 9.05  | 7      | ✅  |
| clasico · dibujo (blanco sobre relleno)    | acento fuerte | 9.58  | 7      | ✅  |
| clasico · dibujo (texto de acento)         | --surface     | 9.58  | 7      | ✅  |
| clasico · vector (blanco sobre relleno)    | acento fuerte | 8.92  | 7      | ✅  |
| clasico · vector (texto de acento)         | --surface     | 8.92  | 7      | ✅  |
| clasico · revelado (blanco sobre relleno)  | acento fuerte | 9.00  | 7      | ✅  |
| clasico · revelado (texto de acento)       | --surface     | 9.00  | 7      | ✅  |
| clasico · video (blanco sobre relleno)     | acento fuerte | 9.01  | 7      | ✅  |
| clasico · video (texto de acento)          | --surface     | 9.01  | 7      | ✅  |
| clasico · motion (blanco sobre relleno)    | acento fuerte | 9.03  | 7      | ✅  |
| clasico · motion (texto de acento)         | --surface     | 9.03  | 7      | ✅  |
| clasico · ui (blanco sobre relleno)        | acento fuerte | 8.96  | 7      | ✅  |
| clasico · ui (texto de acento)             | --surface     | 8.96  | 7      | ✅  |
| clasico · marca (blanco sobre relleno)     | acento fuerte | 8.94  | 7      | ✅  |
| clasico · marca (texto de acento)          | --surface     | 8.94  | 7      | ✅  |
| clasico · contenido (blanco sobre relleno) | acento fuerte | 10.03 | 7      | ✅  |
| clasico · contenido (texto de acento)      | --surface     | 10.03 | 7      | ✅  |
| pastel · foto (blanco sobre relleno)       | acento fuerte | 8.97  | 7      | ✅  |
| pastel · foto (texto de acento)            | --surface     | 8.97  | 7      | ✅  |
| pastel · dibujo (blanco sobre relleno)     | acento fuerte | 9.22  | 7      | ✅  |
| pastel · dibujo (texto de acento)          | --surface     | 9.22  | 7      | ✅  |
| pastel · vector (blanco sobre relleno)     | acento fuerte | 8.71  | 7      | ✅  |
| pastel · vector (texto de acento)          | --surface     | 8.71  | 7      | ✅  |
| pastel · revelado (blanco sobre relleno)   | acento fuerte | 8.70  | 7      | ✅  |
| pastel · revelado (texto de acento)        | --surface     | 8.70  | 7      | ✅  |
| pastel · video (blanco sobre relleno)      | acento fuerte | 8.78  | 7      | ✅  |
| pastel · video (texto de acento)           | --surface     | 8.78  | 7      | ✅  |
| pastel · motion (blanco sobre relleno)     | acento fuerte | 8.79  | 7      | ✅  |
| pastel · motion (texto de acento)          | --surface     | 8.79  | 7      | ✅  |
| pastel · ui (blanco sobre relleno)         | acento fuerte | 8.68  | 7      | ✅  |
| pastel · ui (texto de acento)              | --surface     | 8.68  | 7      | ✅  |
| pastel · marca (blanco sobre relleno)      | acento fuerte | 8.96  | 7      | ✅  |
| pastel · marca (texto de acento)           | --surface     | 8.96  | 7      | ✅  |
| pastel · contenido (blanco sobre relleno)  | acento fuerte | 8.89  | 7      | ✅  |
| pastel · contenido (texto de acento)       | --surface     | 8.89  | 7      | ✅  |
| neon · foto (blanco sobre relleno)         | acento fuerte | 8.87  | 7      | ✅  |
| neon · foto (texto de acento)              | --surface     | 8.87  | 7      | ✅  |
| neon · dibujo (blanco sobre relleno)       | acento fuerte | 9.13  | 7      | ✅  |
| neon · dibujo (texto de acento)            | --surface     | 9.13  | 7      | ✅  |
| neon · vector (blanco sobre relleno)       | acento fuerte | 8.91  | 7      | ✅  |
| neon · vector (texto de acento)            | --surface     | 8.91  | 7      | ✅  |
| neon · revelado (blanco sobre relleno)     | acento fuerte | 8.85  | 7      | ✅  |
| neon · revelado (texto de acento)          | --surface     | 8.85  | 7      | ✅  |
| neon · video (blanco sobre relleno)        | acento fuerte | 8.91  | 7      | ✅  |
| neon · video (texto de acento)             | --surface     | 8.91  | 7      | ✅  |
| neon · motion (blanco sobre relleno)       | acento fuerte | 8.97  | 7      | ✅  |
| neon · motion (texto de acento)            | --surface     | 8.97  | 7      | ✅  |
| neon · ui (blanco sobre relleno)           | acento fuerte | 8.79  | 7      | ✅  |
| neon · ui (texto de acento)                | --surface     | 8.79  | 7      | ✅  |
| neon · marca (blanco sobre relleno)        | acento fuerte | 9.06  | 7      | ✅  |
| neon · marca (texto de acento)             | --surface     | 9.06  | 7      | ✅  |
| neon · contenido (blanco sobre relleno)    | acento fuerte | 9.14  | 7      | ✅  |
| neon · contenido (texto de acento)         | --surface     | 9.14  | 7      | ✅  |

## Alto contraste, tema oscuro

| Par                                        | Fondo         | Ratio | Mínimo |     |
| ------------------------------------------ | ------------- | ----- | ------ | --- |
| --text                                     | --bg          | 21.00 | 7      | ✅  |
| --text-2                                   | --bg          | 19.26 | 7      | ✅  |
| --muted                                    | --bg          | 17.14 | 7      | ✅  |
| --border-strong                            | --bg          | 21.00 | 3      | ✅  |
| --text                                     | --surface     | 21.00 | 7      | ✅  |
| --text-2                                   | --surface     | 19.26 | 7      | ✅  |
| --muted                                    | --surface     | 17.14 | 7      | ✅  |
| --border-strong                            | --surface     | 21.00 | 3      | ✅  |
| --text                                     | --surface2    | 18.10 | 7      | ✅  |
| --text-2                                   | --surface2    | 16.60 | 7      | ✅  |
| --muted                                    | --surface2    | 14.77 | 7      | ✅  |
| --border-strong                            | --surface2    | 18.10 | 3      | ✅  |
| --danger                                   | --surface     | 12.03 | 7      | ✅  |
| clasico · foto (blanco sobre relleno)      | acento fuerte | 9.05  | 7      | ✅  |
| clasico · foto (texto de acento)           | --surface     | 12.46 | 7      | ✅  |
| clasico · dibujo (blanco sobre relleno)    | acento fuerte | 9.58  | 7      | ✅  |
| clasico · dibujo (texto de acento)         | --surface     | 12.85 | 7      | ✅  |
| clasico · vector (blanco sobre relleno)    | acento fuerte | 8.92  | 7      | ✅  |
| clasico · vector (texto de acento)         | --surface     | 14.31 | 7      | ✅  |
| clasico · revelado (blanco sobre relleno)  | acento fuerte | 9.00  | 7      | ✅  |
| clasico · revelado (texto de acento)       | --surface     | 13.16 | 7      | ✅  |
| clasico · video (blanco sobre relleno)     | acento fuerte | 9.01  | 7      | ✅  |
| clasico · video (texto de acento)          | --surface     | 12.25 | 7      | ✅  |
| clasico · motion (blanco sobre relleno)    | acento fuerte | 9.03  | 7      | ✅  |
| clasico · motion (texto de acento)         | --surface     | 12.12 | 7      | ✅  |
| clasico · ui (blanco sobre relleno)        | acento fuerte | 8.96  | 7      | ✅  |
| clasico · ui (texto de acento)             | --surface     | 13.70 | 7      | ✅  |
| clasico · marca (blanco sobre relleno)     | acento fuerte | 8.94  | 7      | ✅  |
| clasico · marca (texto de acento)          | --surface     | 13.01 | 7      | ✅  |
| clasico · contenido (blanco sobre relleno) | acento fuerte | 10.03 | 7      | ✅  |
| clasico · contenido (texto de acento)      | --surface     | 11.96 | 7      | ✅  |
| pastel · foto (blanco sobre relleno)       | acento fuerte | 8.97  | 7      | ✅  |
| pastel · foto (texto de acento)            | --surface     | 13.48 | 7      | ✅  |
| pastel · dibujo (blanco sobre relleno)     | acento fuerte | 9.22  | 7      | ✅  |
| pastel · dibujo (texto de acento)          | --surface     | 15.23 | 7      | ✅  |
| pastel · vector (blanco sobre relleno)     | acento fuerte | 8.71  | 7      | ✅  |
| pastel · vector (texto de acento)          | --surface     | 15.40 | 7      | ✅  |
| pastel · revelado (blanco sobre relleno)   | acento fuerte | 8.70  | 7      | ✅  |
| pastel · revelado (texto de acento)        | --surface     | 16.17 | 7      | ✅  |
| pastel · video (blanco sobre relleno)      | acento fuerte | 8.78  | 7      | ✅  |
| pastel · video (texto de acento)           | --surface     | 12.71 | 7      | ✅  |
| pastel · motion (blanco sobre relleno)     | acento fuerte | 8.79  | 7      | ✅  |
| pastel · motion (texto de acento)          | --surface     | 13.10 | 7      | ✅  |
| pastel · ui (blanco sobre relleno)         | acento fuerte | 8.68  | 7      | ✅  |
| pastel · ui (texto de acento)              | --surface     | 15.95 | 7      | ✅  |
| pastel · marca (blanco sobre relleno)      | acento fuerte | 8.96  | 7      | ✅  |
| pastel · marca (texto de acento)           | --surface     | 14.49 | 7      | ✅  |
| pastel · contenido (blanco sobre relleno)  | acento fuerte | 8.89  | 7      | ✅  |
| pastel · contenido (texto de acento)       | --surface     | 12.91 | 7      | ✅  |
| neon · foto (blanco sobre relleno)         | acento fuerte | 8.87  | 7      | ✅  |
| neon · foto (texto de acento)              | --surface     | 11.27 | 7      | ✅  |
| neon · dibujo (blanco sobre relleno)       | acento fuerte | 9.13  | 7      | ✅  |
| neon · dibujo (texto de acento)            | --surface     | 15.70 | 7      | ✅  |
| neon · vector (blanco sobre relleno)       | acento fuerte | 8.91  | 7      | ✅  |
| neon · vector (texto de acento)            | --surface     | 15.75 | 7      | ✅  |
| neon · revelado (blanco sobre relleno)     | acento fuerte | 8.85  | 7      | ✅  |
| neon · revelado (texto de acento)          | --surface     | 17.97 | 7      | ✅  |
| neon · video (blanco sobre relleno)        | acento fuerte | 8.91  | 7      | ✅  |
| neon · video (texto de acento)             | --surface     | 9.75  | 7      | ✅  |
| neon · motion (blanco sobre relleno)       | acento fuerte | 8.97  | 7      | ✅  |
| neon · motion (texto de acento)            | --surface     | 10.76 | 7      | ✅  |
| neon · ui (blanco sobre relleno)           | acento fuerte | 8.79  | 7      | ✅  |
| neon · ui (texto de acento)                | --surface     | 17.43 | 7      | ✅  |
| neon · marca (blanco sobre relleno)        | acento fuerte | 9.06  | 7      | ✅  |
| neon · marca (texto de acento)             | --surface     | 13.44 | 7      | ✅  |
| neon · contenido (blanco sobre relleno)    | acento fuerte | 9.14  | 7      | ✅  |
| neon · contenido (texto de acento)         | --surface     | 10.36 | 7      | ✅  |
