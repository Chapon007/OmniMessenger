import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function getOrgId(req: Request, supabaseClient: SupabaseClient): Promise<string> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) throw new Error('Отсутствует заголовок авторизации');

  const { data: { user }, error: userError } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (userError || !user) throw new Error('Неверный токен');

  const { data: userRecord, error: dbError } = await supabaseClient
    .from('users')
    .select('org_id')
    .eq('auth_user_id', user.id)
    .single();

  if (dbError || !userRecord?.org_id) throw new Error('Пользователь не привязан к организации');
  
  return userRecord.org_id;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
      }
    });
  }

  try {
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const orgId = await getOrgId(req, adminClient);

    const { agentId, knowledgeBaseId } = await req.json();

    if (!agentId || !knowledgeBaseId) {
      throw new Error('Необходимо указать ID агента и ID базы знаний.');
    }

    // ПРОВЕРКА 1: Агент принадлежит организации
    const { data: agent, error: agentError } = await adminClient
      .from('messenger_accounts')
      .select('id')
      .eq('id', agentId)
      .eq('org_id', orgId)
      .single();

    if (agentError || !agent) {
      throw new Error('Агент не найден или у вас нет прав доступа.');
    }

    // ПРОВЕРКА 2: База знаний принадлежит организации
    const { data: kb, error: kbError } = await adminClient
      .from('knowledge_bases')
      .select('id')
      .eq('id', knowledgeBaseId)
      .eq('org_id', orgId)
      .single();

    if (kbError || !kb) {
      throw new Error('База знаний не найдена или у вас нет прав доступа.');
    }

    // ДЕЙСТВИЕ: Удаляем старую связь (если есть)
    await adminClient
      .from('knowledge_base_agents')
      .delete()
      .eq('messenger_account_id', agentId);

    // ДЕЙСТВИЕ: Создаем новую связь
    const { error: linkError } = await adminClient
      .from('knowledge_base_agents')
      .insert({
        knowledge_base_id: knowledgeBaseId,
        messenger_account_id: agentId
      });

    if (linkError) throw linkError;

    return new Response(
      JSON.stringify({
        success: true,
        message: "Агент успешно привязан к базе знаний."
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        status: 200
      }
    );

  } catch (error) {
    console.error('Error in link-agent-to-knowledge-base:', error);
    
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        status: 400
      }
    );
  }
});
