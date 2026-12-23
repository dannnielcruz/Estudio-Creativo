import { describe, expect, it } from "vitest";
import { ALL_FORMATS, AudioSample, AudioSampleSource, BufferSource, BufferTarget, EncodedPacket, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output } from "mediabunny";
import { NTSC_23976, NTSC_2997, NTSC_5994, fpsRational, frameCountFor, frameTime } from "@estudio/document";

/**
 * Escribe un MP4 de 10 minutos con los mismos instantes que usa la exportación (paquetes de imagen simulados y audio PCM real)
 * y lo vuelve a leer: cada fotograma debe caer exactamente en i·1001/num y el audio terminar junto con la imagen.
 */
describe("MP4 a 23,976 / 29,97 / 59,94 en un clip largo", () => {
  const SECONDS = 600, RATE = 8000;
  for (const fps of [NTSC_23976, NTSC_2997, NTSC_5994]) {
    it(`${fps.toFixed(3)} fps sin desfase`, async () => {
      const { num } = fpsRational(fps);
      const n = frameCountFor(SECONDS, fps);
      const target = new BufferTarget();
      const output = new Output({ format: new Mp4OutputFormat(), target });
      const video = new EncodedVideoPacketSource("vp8");
      const audio = new AudioSampleSource({ codec: "pcm-s16" });
      output.addVideoTrack(video, { frameRate: fps });
      output.addAudioTrack(audio);
      await output.start();
      const meta = { decoderConfig: { codec: "vp8", codedWidth: 16, codedHeight: 16 } };
      for (let i = 0; i < n; i++) await video.add(new EncodedPacket(new Uint8Array([1]), i % 60 ? "delta" : "key", frameTime(i, fps), frameTime(1, fps)), meta);
      for (let s = 0; s < SECONDS; s++) {
        const sample = new AudioSample({ data: new Int16Array(RATE), format: "s16", numberOfChannels: 1, sampleRate: RATE, timestamp: s });
        await audio.add(sample); sample.close();
      }
      await output.finalize();

      const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(target.buffer!) });
      const v = (await input.getPrimaryVideoTrack())!, a = (await input.getPrimaryAudioTrack())!;
      let i = 0;
      for await (const p of new EncodedPacketSink(v).packets()) {
        expect(Math.round(p.timestamp * num)).toBe(i * 1001);
        i++;
      }
      expect(i).toBe(n);
      expect(Math.abs((await v.computeDuration()) - (await a.computeDuration()))).toBeLessThan(frameTime(1, fps));
    }, 60_000);
  }
});
