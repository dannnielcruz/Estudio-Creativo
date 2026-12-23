import type { NetworkId } from "./client";

export interface Step { text: string; link?: string; copy?: string; copyLabel?: string }

/** Texto base para la política de privacidad que Meta pide publicar. */
export const PRIVACY_TEXT = `Política de privacidad

Esta aplicación la usa únicamente su propietario para publicar contenido propio en sus páginas y cuentas. No recoge, guarda ni comparte datos de otras personas. El permiso de acceso se guarda solo en el equipo del propietario y se borra al desconectar la cuenta.

Para pedir la eliminación de datos o hacer preguntas: (escribe aquí tu correo de contacto).`;

/** Pasos para alguien que nunca ha registrado una app. Los nombres de los botones son los de cada sitio. */
export const GUIDES: Partial<Record<NetworkId, { intro: string; steps: Step[] }>> = {
  facebook: {
    intro: "Publica fotos, carruseles y reels en una página de Facebook (no en un perfil personal). Es gratis y toma unos 15 minutos la primera vez.",
    steps: [
      { text: "Entra con tu cuenta de Facebook y acepta registrarte como desarrollador.", link: "https://developers.facebook.com/" },
      { text: "En «Mis apps» elige «Crear app» y el caso de uso para administrar tu página. Ponle el nombre que quieras." },
      { text: "Meta pide una política de privacidad publicada. Puedes publicarla gratis en Google Sites: crea una página, pega el texto base, pon tu correo, pulsa «Publicar» y copia la dirección.", link: "https://sites.google.com/new", copy: PRIVACY_TEXT, copyLabel: "Copiar texto base" },
      { text: "En «Configuración de la app» y luego «Básica», pega la dirección de tu política de privacidad, elige una categoría y sube un ícono. Después pulsa «Publicar». Sin este paso, lo que publiques solo lo ves tú." },
      { text: "Abre el Explorador de la API Graph, elige tu app, pide un token de usuario con estos permisos y marca tu página cuando pregunte.", link: "https://developers.facebook.com/tools/explorer/", copy: "pages_show_list,pages_read_engagement,pages_manage_posts" },
      { text: "Pega ese token en el depurador y pulsa «Ampliar token de acceso». El token ampliado dura 60 días en vez de una hora. El de tu página, que es el que Estudio guarda, no vence, aunque Meta puede pedir que renueves el acceso cada 90 días.", link: "https://developers.facebook.com/tools/debug/accesstoken/" },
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
  instagram: {
    intro: "Publica reels en tu cuenta profesional. Las imágenes todavía van con el paquete manual, porque Instagram las pide desde una dirección pública. Es gratis.",
    steps: [
      { text: "En la app de Instagram, pasa tu cuenta a profesional y únela a tu página de Facebook." },
      { text: "Si ya conectaste Facebook aquí, usa la misma app de Meta. Si no, sigue los pasos 1 a 3 de la guía de Facebook." },
      { text: "En tu app de Meta agrega el producto de Instagram con inicio de sesión de Facebook.", link: "https://developers.facebook.com/apps/" },
      { text: "En el Explorador de la API Graph pide un token de usuario con estos permisos y marca tu página y tu cuenta de Instagram.", link: "https://developers.facebook.com/tools/explorer/", copy: "instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement" },
      { text: "Pega ese token en el depurador y pulsa «Ampliar token de acceso».", link: "https://developers.facebook.com/tools/debug/accesstoken/" },
      { text: "Pega abajo el token ampliado y elige la página unida a tu Instagram." },
    ],
  },
  linkedin: {
    intro: "Publica fotos, varias fotos y videos en tu perfil. Es gratis. El permiso dura 60 días y después se repite el último paso.",
    steps: [
      { text: "Crea una app. LinkedIn pide unirla a una página de empresa: puedes crear una gratis en el momento.", link: "https://www.linkedin.com/developers/apps/new" },
      { text: "En la pestaña «Products» agrega «Share on LinkedIn» y «Sign In with LinkedIn using OpenID Connect»." },
      { text: "Abre el generador de tokens, elige tu app y marca estos permisos.", link: "https://www.linkedin.com/developers/tools/oauth/token-generator", copy: "openid profile w_member_social" },
      { text: "Acepta, copia el token que aparece y pégalo abajo." },
    ],
  },
};


export const DISABLED_REASON: Partial<Record<NetworkId, string>> = {
  tiktok: "TikTok no acepta apps de uso personal, así que no se puede publicar en público.",
  pinterest: "Pinterest solo publica en público tras revisar la app.",
  x: "X cobra por cada publicación. Queda desactivada.",
};
