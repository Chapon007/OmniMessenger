// Этот код нужно полностью вставить в файл /supabase/functions/create-organization/index.ts

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Вспомогательная функция для получения ID пользователя из JWT токена
async function getUserIdFromToken(req: Request, supabaseClient: SupabaseClient): Promise<string> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    throw new Error('Missing authorization header');
  }
  const { data: { user }, error } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (error || !user) {
    throw new Error('Invalid token');
  }
  return user.id;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    } });
  }

  try {
    // 1. Получаем название организации из запроса
    const { organizationName } = await req.json();
    if (!organizationName || organizationName.trim() === '') {
      throw new Error('Название организации не может быть пустым.');
    }

    // 2. Создаем обычный и админский клиенты Supabase
    const supabaseClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // 3. Получаем ID пользователя, который отправил запрос (он уже должен быть залогинен)
    const authUserId = await getUserIdFromToken(req, supabaseClient);

    // 4. Создаем новую организацию в таблице 'organizations'
    const { data: newOrg, error: orgError } = await adminClient
      .from('organizations')
      .insert({ name: organizationName.trim() })
      .select('id')
      .single();

    if (orgError) throw orgError;

    // 5. "Прописываем" пользователя в эту организацию: обновляем его запись в таблице 'users'
    const { error: userError } = await adminClient
      .from('users')
      .update({ org_id: newOrg.id })
      .eq('auth_user_id', authUserId);
      
    if (userError) throw userError;

    // 6. Возвращаем успешный ответ
    return new Response(JSON.stringify({ success: true, organizationId: newOrg.id }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      status: 200,
    });

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      status: 400,
    });
  }
});