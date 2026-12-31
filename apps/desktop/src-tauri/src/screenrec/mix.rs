//! Suma el micrófono y el sonido del equipo en una sola pista (estéreo, 48 kHz), alineados por su hora.

pub const RATE: i64 = 48_000;
/// Desfase que se toma por ruido del reloj: el bloque sigue al anterior sin huecos ni encimes.
const SLACK: i64 = RATE / 100;
/// Si una fuente se calla, no se espera por ella más que esto.
const PATIENCE: i64 = RATE;

pub struct Mixer {
    /// Qué fuentes se esperan: [sonido del equipo, micrófono].
    expected: [bool; 2],
    ends: [Option<i64>; 2],
    /// Muestra (por canal) en la que empieza `buf`.
    start: i64,
    buf: Vec<[f32; 2]>,
}

impl Mixer {
    pub fn new(sound: bool, mic: bool) -> Self {
        Self { expected: [sound, mic], ends: [None, None], start: 0, buf: Vec::new() }
    }

    /// `at` es la muestra, contada desde que empezó el video. Lo ya entregado se ignora.
    pub fn add(&mut self, source: usize, mut at: i64, frames: &[[f32; 2]]) {
        let source = source.min(1);
        if let Some(end) = self.ends[source] {
            if (at - end).abs() <= SLACK {
                at = end;
            }
        }
        // Una hora disparatada (otro reloj) no debe reservar memoria sin límite.
        if at > self.start + self.buf.len() as i64 + 30 * RATE {
            return;
        }
        self.ends[source] = Some(at + frames.len() as i64);
        for (i, f) in frames.iter().enumerate() {
            let pos = at + i as i64 - self.start;
            if pos < 0 {
                continue;
            }
            let pos = pos as usize;
            if pos >= self.buf.len() {
                self.buf.resize(pos + 1, [0.0; 2]);
            }
            self.buf[pos][0] += f[0];
            self.buf[pos][1] += f[1];
        }
    }

    /// Lo que ya no puede cambiar (o todo, al terminar): muestra inicial y audio intercalado.
    pub fn drain(&mut self, all: bool) -> Option<(i64, Vec<f32>)> {
        let end = self.start + self.buf.len() as i64;
        let mut upto = end;
        if !all {
            let slowest = (0..2).filter(|&i| self.expected[i]).map(|i| self.ends[i].unwrap_or(0)).min().unwrap_or(end);
            upto = slowest.max(end - PATIENCE).min(end);
        }
        let n = usize::try_from(upto - self.start).unwrap_or(0);
        if n == 0 {
            return None;
        }
        let at = self.start;
        let out = self.buf.drain(..n).flat_map(|f| [f[0].clamp(-1.0, 1.0), f[1].clamp(-1.0, 1.0)]).collect();
        self.start = upto;
        Some((at, out))
    }
}

/// Tamaño del video: lado mayor de 2560 como mucho y lados pares (lo exige H.264).
pub fn fit(width: f64, height: f64) -> (usize, usize) {
    let k = (2560.0 / width.max(height).max(1.0)).min(1.0);
    let even = |v: f64| ((v * k / 2.0).round() as usize).max(8) * 2;
    (even(width), even(height))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn micro_y_equipo_se_suman_cuando_los_dos_han_llegado() {
        let mut m = Mixer::new(true, true);
        m.add(0, 0, &[[0.75, 0.25]; 960]);
        assert!(m.drain(false).is_none(), "falta el micrófono");
        m.add(1, 0, &[[0.5, 0.0]; 480]);
        let (at, out) = m.drain(false).unwrap();
        assert_eq!((at, out.len()), (0, 960));
        assert_eq!(&out[..2], &[1.0, 0.25]);
        let (at, out) = m.drain(true).unwrap();
        assert_eq!((at, out.len()), (480, 960));
        assert_eq!(&out[..2], &[0.75, 0.25]);
    }

    #[test]
    fn una_fuente_callada_no_frena_a_la_otra_y_el_reloj_no_deja_huecos() {
        let mut m = Mixer::new(true, true);
        m.add(0, 0, &[[0.1, 0.1]; 48_000]);
        m.add(0, 48_100, &[[0.1, 0.1]; 48_000]);
        let (at, out) = m.drain(false).unwrap();
        assert_eq!((at, out.len() / 2), (0, 48_000));
        assert_eq!(m.drain(true).unwrap().1.len() / 2, 48_000);
    }

    #[test]
    fn una_hora_disparatada_no_reserva_memoria() {
        let mut m = Mixer::new(false, true);
        m.add(1, i64::MAX / 2, &[[0.1, 0.1]; 10]);
        assert!(m.drain(true).is_none());
    }

    #[test]
    fn el_tamano_es_par_y_no_pasa_de_2560() {
        assert_eq!(fit(3456.0, 2234.0), (2560, 1654));
        assert_eq!(fit(801.0, 601.0), (802, 602));
    }
}
