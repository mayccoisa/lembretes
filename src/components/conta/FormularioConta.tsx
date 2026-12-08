import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import type { useConta } from '../../hooks/useConta';
import { Botao } from '../ui/Botao';
import { CampoTexto } from '../ui/CampoTexto';

export const textosFormulario = {
  entrar: {
    titulo: 'Entre na sua conta', descricao: 'Use o mesmo e-mail que você usa nos outros aparelhos.',
    acao: 'Entrar', andamento: 'Entrando…',
  },
  criar: {
    titulo: 'Crie sua conta', descricao: 'Escolha um e-mail e uma senha para acessar seus lembretes.',
    acao: 'Criar conta', andamento: 'Criando conta…',
  },
  redefinir: {
    titulo: 'Redefina sua senha', descricao: 'Informe seu e-mail para receber um link de redefinição.',
    acao: 'Enviar link', andamento: 'Enviando…',
  },
};

export function FormularioConta({ dados }: { dados: ReturnType<typeof useConta> }) {
  const campoEmail = useRef<HTMLInputElement>(null);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const { acao, email, setEmail, ocupado, erro, aviso, mudarAcao, enviarSenha } = dados;
  const texto = textosFormulario[acao];

  useEffect(() => { campoEmail.current?.focus(); }, []);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    const form = new FormData(evento.currentTarget);
    void enviarSenha(String(form.get('senha') ?? ''));
  }

  return (
    <form onSubmit={enviar} aria-busy={ocupado} aria-labelledby="entrada-conta-titulo" className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="conta-email" className="block text-sm font-medium">E-mail</label>
        <CampoTexto ref={campoEmail} id="conta-email" name="email" type="email" autoComplete="username"
          className="border-ink-muted! focus-within:border-brand!"
          required value={email} onChange={(evento) => setEmail(evento.target.value)}
          aria-describedby={erro ? 'conta-erro' : undefined} />
      </div>
      {acao !== 'redefinir' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="conta-senha" className="text-sm font-medium">Senha</label>
            {acao === 'entrar' && (
              <Botao variante="fantasma" disabled={ocupado} onClick={() => mudarAcao('redefinir')}>Esqueci a senha</Botao>
            )}
          </div>
          <CampoTexto id="conta-senha" name="senha" type={mostrarSenha ? 'text' : 'password'}
            className="border-ink-muted! focus-within:border-brand!"
            required minLength={acao === 'criar' ? 6 : undefined}
            autoComplete={acao === 'criar' ? 'new-password' : 'current-password'}
            aria-describedby={[acao === 'criar' && 'conta-dica-senha', erro && 'conta-erro'].filter(Boolean).join(' ') || undefined}
            acaoDireita={
              <Botao variante="fantasma" apenasIcone className="-me-2 border-transparent"
                aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                aria-controls="conta-senha" onClick={() => setMostrarSenha((visivel) => !visivel)}>
                {mostrarSenha ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
              </Botao>
            } />
          {acao === 'criar' && <p id="conta-dica-senha" className="text-xs text-ink-secondary">Use pelo menos 6 caracteres.</p>}
        </div>
      )}
      {erro && (
        <div id="conta-erro" role="alert" className="flex items-start gap-2 rounded-lg bg-danger-soft p-3 text-xs text-danger">
          <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />{erro}
        </div>
      )}
      {aviso && <p role="status" className="rounded-lg bg-subtle p-3 text-xs text-ink-secondary">{aviso}</p>}
      <Botao type="submit" variante="primario" disabled={ocupado} tamanho="amplo" className="w-full justify-center">
        {ocupado ? texto.andamento : texto.acao}
        {ocupado ? <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" /> : <ArrowRight aria-hidden="true" className="h-4 w-4" />}
      </Botao>
      {dados.googleDisponivel && acao !== 'redefinir' && (
        <>
          <p aria-hidden="true" className="text-center text-xs text-ink-secondary">ou</p>
          <Botao variante="suave" disabled={ocupado} tamanho="amplo" className="w-full justify-center" onClick={() => void dados.entrarGoogle()}>
            Entrar com Google
          </Botao>
        </>
      )}
    </form>
  );
}
