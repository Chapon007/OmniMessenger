// Этот код нужно полностью вставить в файл /supabase/functions/sign-up/index.ts

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Вспомогательная функция для красивых русских ошибок
function getRussianErrorMessage(error: any): string {
  const errorMessage = error.message || 'Произошла неизвестная ошибка.';
  
  if (errorMessage.includes('duplicate key value violates unique constraint "users_email_key"')) {
    return 'Пользователь с таким email уже существует.';
  }
  if (errorMessage.includes('Password should be at least 6 characters')) {
    return 'Пароль должен содержать не менее 6 символов.';
  }
  if (errorMessage.includes('Basic plan not found')) {
      return 'Критическая ошибка конфигурации: не найден базовый тарифный план. Свяжитесь с поддержкой.';
  }
  
  // Возвращаем исходное сообщение, если не нашли знакомую ошибку
  return errorMessage;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    } });
  }

  try {
    const { email, password } = await req.json();

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: { user }, error: signUpError } = await adminClient.auth.signUp({
      email: email,
      password: password,
    });

    if (signUpError) throw signUpError;
    if (!user) throw new Error("User creation failed unexpectedly.");

    const { data: basicPlan, error: planError } = await adminClient
      .from('subscription_plans')
      .select('id')
      .eq('plan_code', 'basic')
      .single();

    if (planError || !basicPlan) {
      await adminClient.auth.admin.deleteUser(user.id);
      throw new Error("Basic plan not found. User creation has been rolled back.");
    }

    const trialEndDate = new Date();
    trialEndDate.setDate(trialEndDate.getDate() + 7);

    const { error: subscriptionError } = await adminClient
      .from('subscriptions')
      .insert({
        user_id: user.id,
        plan_id: basicPlan.id,
        current_status: 'TRIAL_ACTIVE',
        trial_started_at: new Date().toISOString(),
        trial_expires_at: trialEndDate.toISOString(),
      });

    if (subscriptionError) {
      await adminClient.auth.admin.deleteUser(user.id);
      throw subscriptionError;
    }

    return new Response(JSON.stringify({ message: "User created and trial started successfully", userId: user.id }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      status: 200,
    });

  } catch (error) {
    // Используем нашу новую функцию для перевода ошибки
    const russianError = getRussianErrorMessage(error);
    return new Response(JSON.stringify({ error: russianError }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      status: 400,
    });
  }
});