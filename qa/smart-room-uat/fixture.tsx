import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {PremiumConfirmationProvider} from '@/components/premium-confirmation';
import {FormulirPemesanan} from '@/components/formulir-pemesanan';
import '@/styles.css';
const client=new QueryClient();
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><PremiumConfirmationProvider><FormulirPemesanan mode="check_in" onClose={()=>{}} onSaved={async()=>{throw Error('Synthetic UAT: writes forbidden')}}/></PremiumConfirmationProvider></QueryClientProvider>);
