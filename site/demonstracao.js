const exemplo = document.querySelector('#demo-laco');
const acao = document.querySelector('#demo-acao');
const estado = document.querySelector('#demo-estado');

acao.hidden = false;
acao.addEventListener('click', () => {
  const desfeito = exemplo.classList.toggle('demo-desfeito');
  acao.textContent = desfeito ? 'Reamarrar o laço' : 'Desfazer o laço';
  estado.textContent = desfeito ? 'Lembrete concluído.' : 'Lembrete ativo.';
});
