# @suite/studio

Modelo de configuración **por tenant** de Studio ([D-053](../../../DECISIONS.md#decisiones-locales)). Las soluciones son SaaS
multi-tenant: cada tenant configura su marca, los nodos de comunicación de cada módulo y la simulación de red.

- **Configuración general** (`StudioConfig`): la edita Studio, en la Shell (`satelite_ssm`).
- **Configuración de la aplicación** (`AppConfig`): la edita cada sistema (en MDM, «Configuración de MDM»). Cada sección
  puede heredar de la general.
- `resolveAppSettings` combina las dos con este orden: aplicación → general → valores por omisión.
- `createStudioStore` guarda en un `Storage` (hoy `localStorage`) con una clave por tenant, hasta que exista el servicio
  de configuración ([G-656](../../../GAPS.md)).

## Kit de marca (white labeling)

La marca es del **tenant**, igual en todos sus sistemas ([D-054](../../../DECISIONS.md#decisiones-locales)):

- `BrandKit`: identidad, recursos gráficos, paleta (semillas), tipografía y elementos. `DEFAULT_BRAND_KIT` es la marca de la
  plataforma; `defaultBrandKit(nombre)`, la de un tenant que aún no definió la suya.
- `BrandingRecord`: lo publicado y el borrador, con la revisión y las fechas. En el modo simulado se guarda en
  `studio.v1.<tenant>.branding`; detrás del gateway, MDM lee lo publicado del servidor de la suite ([D-065](../../../DECISIONS.md#decisiones-locales)).
- `createBrandingPort`: el puerto que entrega el anfitrión con el tenant de la sesión (`SystemContext.branding`): guardar el
  borrador, publicar, descartar y previsualizar el borrador en una sola pestaña.
- `brandKitTheme` da la entrada del tema en tiempo de ejecución de `@sil/ui-tokens` (`compileTheme`, `themeStyleSheet`), que
  deriva todos los roles de M3 de las semillas conservando el contraste; `brandKitBranding`, lo que pinta `@suite/ui`.

**Para añadir un atributo:** súmalo a su sección del `BrandKit`, a `DEFAULT_BRAND_KIT` y a su lector en `parseBrandKit`. La
lectura es tolerante campo a campo: lo ya guardado sigue valiendo y toma el valor por omisión del atributo nuevo.

Sin React. Su única dependencia es `@sil/ui-tokens`.
