import { createClient } from '@supabase/supabase-js';

const supaUrl = 'https://igwvnmztkdrshqdxtslg.supabase.co';
const supaKey = 'sb_publishable_vLrAYOp4V46ucbEYlLZPhg_o9fYz54Y'; 
const supabase = createClient(supaUrl, supaKey);

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST' });

    try {
        const payload = req.body;
        const txid = payload.transaction_id || payload[0]?.transaction_id || payload.txid;
        
        if (!txid) return res.status(400).json({ erro: 'Sem TXID' });

        const { data: deposito, error: erroBusca } = await supabase
            .from('historico_depositos')
            .select('*')
            .eq('hash_transacao', txid)
            .eq('status', 'PENDENTE')
            .single();

        if (erroBusca || !deposito) return res.status(200).json({ status: 'Ignorado' });

        const id_cliente = deposito.identificador;
        const rawValue = payload.value || payload[0]?.value || 0; 
        
        let valorInjetado = rawValue > 1000 ? rawValue / 1000000 : parseFloat(rawValue);

        if (valorInjetado <= 0) return res.status(400).json({ erro: 'Valor zerado' });

        await supabase.from('historico_depositos').update({ status: 'APROVADO' }).eq('id', deposito.id);

        const { data: contaGas } = await supabase.from('clientes_gas').select('saldo_gas').eq('identificador', id_cliente).single();
        let saldoAtual = parseFloat(contaGas?.saldo_gas || 0);
        let novoSaldo = saldoAtual + valorInjetado;

        await supabase.from('clientes_gas').update({ saldo_gas: novoSaldo }).eq('identificador', id_cliente);

        return res.status(200).json({ sucesso: true, cliente: id_cliente, valor: valorInjetado });
    } catch (error) {
        return res.status(500).json({ erro: error.message });
    }
}
