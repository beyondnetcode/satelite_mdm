import { registerMockGatewayProvider } from '../infrastructure/MdmGatewayProvider.tsx';
import { MockMdmGatewayProvider } from '../infrastructure/MockMdmGatewayProvider.tsx';

// Las pruebas montan MDM con el mock registrado de forma estática: el montaje es síncrono, sin `Suspense` de carga.
registerMockGatewayProvider(MockMdmGatewayProvider);
