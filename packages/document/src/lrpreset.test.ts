import { describe, expect, it } from "vitest";
import { applyPreset, makeAdjustments, presetsFromJson, presetsToJson } from "./develop";
import { parseLightroomXmp } from "./lrpreset";

const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
 crs:Exposure2012="+0.50" crs:Contrast2012="-20" crs:Highlights2012="-40" crs:SaturationAdjustmentBlue="+30" crs:Sharpness="60"
 crs:ColorNoiseReduction="25" crs:ParametricShadows="+12" crs:ColorGradeMidtoneSat="0" crs:IncrementalTemperature="+15">
 <crs:Name><rdf:Alt><rdf:li xml:lang="x-default">Tarde dorada &amp; suave</rdf:li></rdf:Alt></crs:Name>
 <crs:ToneCurvePV2012><rdf:Seq><rdf:li>0, 20</rdf:li><rdf:li>128, 128</rdf:li><rdf:li>255, 240</rdf:li></rdf:Seq></crs:ToneCurvePV2012>
 <crs:MaskGroupBasedCorrections><rdf:Seq><rdf:li crs:Exposure2012="3"/></rdf:Seq></crs:MaskGroupBasedCorrections>
</rdf:Description></rdf:RDF></x:xmpmeta>`;

describe("preajustes de Lightroom", () => {
  it("traduce lo equivalente y avisa del resto", () => {
    const { preset, skipped } = parseLightroomXmp(XMP);
    expect(preset.name).toBe("Tarde dorada & suave");
    expect(preset.adjustments).toMatchObject({ exposure: 0.5, contrast: -20, highlights: -40, sharpen: 40, temperature: 15 });
    expect(preset.adjustments.hsl[5].s).toBe(30);
    expect(preset.adjustments.curves.rgb[0].y).toBeCloseTo(20 / 255);
    expect(skipped).toEqual(["Curva paramétrica", "Máscaras y correcciones locales"]);
  });
  it("lee ajustes escritos como elementos y aproxima el balance en kelvin", () => {
    const r = parseLightroomXmp(`<r xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"><crs:Temperature>7000</crs:Temperature><crs:Vibrance>12</crs:Vibrance></r>`, "mio");
    expect(r.preset.name).toBe("mio");
    expect(r.preset.adjustments.temperature).toBeGreaterThan(20);
    expect(r.approximate).toEqual(["Temperatura en kelvin"]);
  });
  it("solo cambia lo que trae, también tras guardarse como archivo", () => {
    const current = makeAdjustments({ shadows: 33, exposure: -1 });
    const [p] = presetsFromJson(presetsToJson([parseLightroomXmp(XMP).preset]));
    expect(applyPreset(current, p)).toMatchObject({ shadows: 33, exposure: 0.5 });
  });
  it("rechaza lo que no es un preajuste", () => {
    expect(() => parseLightroomXmp("<a/>")).toThrow();
  });
});
