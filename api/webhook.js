import { createClient } from '@supabase/supabase-js';

const supaUrl = 'https://igwvnmztkdrshqdxtslg.supabase.co';
const supaKey = 'sb_publishable_vLrAYOp4V46ucbEYlLZPhg_o9fYz54Y'; 
const tronApiKey = '77219f6b-f4e1-40c7-a665-a860eb9489a3'; // Sua chave LionEngineRadarTRC
const carteiraTron = 'TEhE98DkNoeWqC6pQY9y9D86p5R5N4y9N4'; // Endereço que o Atlas monitora

const supabase = createClient(supaUrl, supaKey);

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST' });

    try {
        const payload = req.body;

        // --- LÓGICA DO RADAR TRON (ACIONADO PELO SUPABASE CRON) ---
        if (payload.source === 'tron_radar_cron') {
            // 1. Pergunta para a TronGrid quais foram as últimas transações
            const response = await fetch(`https://api.trongrid.io/v1/accounts/${carteiraTron}/transactions/trc20?limit=5`, {
                headers: { 'TRON-PRO-API-KEY': tronApiKey }
            });
            const data = await response.json();
            
            if (!data.success || !data.data) return res.status(200).json({ status: 'TronGrid sem dados novos' });

            // 2. Varre as transações encontradas
            for (const tx of data.data) {
                if (tx.token_info.symbol === 'USDT') {
                    // Tenta processar cada uma como se fosse um webhook comum
                    await processarDeposito(tx.transaction_id, tx.value, res);
                }
            }
            return res.status(200).json({ status: 'Varredura Tron finalizada' });
        }

        // --- LÓGICA DO WEBHOOK COMUM (MORALIS / OUTROS) ---
        const txid = payload.transaction_id || payload[0]?.transaction_id || payload.txid;
        const rawValue = payload.value || payload[0]?.value || 0;
        
        if (!txid) return res.status(200).json({ status: 'Ignorado: Sem TXID' });
        
        await processarDeposito(txid, rawValue, res);
        return res.status(200).json({ status: 'Processado via Webhook' });

    } catch (error) {
        return res.status(500).json({ erro: error.message });
    }
}

// Função auxiliar para evitar repetição de código
async function processarDeposito(txid, value, res) {
    const { data: deposito, error } = await supabase
        .from('historico_depositos')
        .select('*')
        .eq('hash_transacao', txid)
        .eq('status', 'PENDENTE')
        .single();

    if (error || !deposito) return;

    const id_cliente = deposito.identificador;
    let valorInjetado = value > 1000000 ? value / 1000000 : parseFloat(value);

    // 1. Aprova o depósito
    await supabase.from('historico_depositos').update({ status: 'APROVADO' }).eq('id', deposito.id);

    // 2. Injeta o Gás
    const { data: contaGas } = await supabase.from('clientes_gas').select('saldo_gas').eq('identificador', id_cliente).single();
    let novoSaldo = parseFloat(contaGas?.saldo_gas || 0) + valorInjetado;
    
    await supabase.from('clientes_gas').update({ saldo_gas: novoSaldo }).eq('identificador', id_cliente);
}
