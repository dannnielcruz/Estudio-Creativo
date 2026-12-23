import type { NetworkId } from "./client";

export interface Step { text: string; link?: string; copy?: string }

/** Pasos para alguien que nunca ha registrado una app. Los nombres de los botones son los de cada sitio. */
export const GUIDES: Partial<Record<NetworkId, { intro: string; steps: Step[] }>> = {
  facebook: {
    intro: "Publica fotos, carruseles y reels en una página de Facebook (no en un perfil personal). Es gratis y toma unos 15 minutos la primera vez.",
    steps: [
      { text: "Entra con tu cuenta de Facebook y acepta registrarte como desarrollador.", link: "https://developers.facebook.com/" },
      { text: "En «Mis apps» elige «Crear app» y el caso de uso para administrar tu página. Ponle el nombre que quieras." },
      { text: "En «Configuración de la app» y luego «Básica», pega la dirección de tu política de privacidad (Meta la exige), elige una categoría y sube un ícono. Después pulsa «Publicar». Sin este paso, lo que publiques solo lo ves tú." },
      { text: "Abre el Explorador de la API Graph, elige tu app, pide un token de usuario con estos permisos y marca tu página cuando pregunte.", link: "https://developers.facebook.com/tools/explorer/", copy: "pages_show_list,pages_read_engagement,pages_manage_posts" },
      { text: "Pega ese token en el depurador y pulsa «Ampliar token de acceso». Así dura 60 días en vez de una hora.", link: "https://developers.facebook.com/tools/debug/accesstoken/" },
      { text: "Pega abajo el token ampliado y elige tu página." },
    ],
  },
  youtube: {
    intro: "Sube videos a tu canal. Es gratis y toma unos 15 minutos la primera vez.",
    steps: [
      { text: "Entra con la cuenta de Google de tu canal y crea un proyecto.", link: "https://console.cloud.google.com/projectcreate" },
      { text: "Busca «YouTube Data API v3» en la biblioteca y pulsa «Habilitar».", link: "https://console.cloud.google.com/apis/library/youtube.googleapis.com" },
      { text: "En «Google Auth Platform» llena el nombre de la app y tu correo, con público «Externo». Luego pulsa «Publicar app»: en modo de prueba el permiso vence cada 7 días.", link: "https://console.cloud.google.com/auth/overview" },
      { text: "En «Clientes» crea uno de tipo «App de escritorio».", link: "https://console.cloud.google.com/auth/clients" },
      { text: "Copia abajo el ID de cliente y el secreto, y pulsa «Conectar». Se abre el navegador. Si Google avisa que la app no está verificada, es la tuya: elige «Configuración avanzada» y continúa." },
    ],
  },
};

export const DISABLED_REASON: Partial<Record<NetworkId, string>> = {
  instagram: "Llega en la siguiente entrega. Mientras tanto usa el paquete para publicar.",
  linkedin: "Llega después de Instagram. Mientras tanto usa el paquete para publicar.",
  tiktok: "TikTok no acepta apps de uso personal, así que no se puede publicar en público. Usa el paquete para publicar.",
  pinterest: "Pinterest solo publica en público tras revisar la app. Usa el paquete para publicar.",
  x: "X cobra por cada publicación. Queda desactivada; usa el paquete para publicar.",
};
