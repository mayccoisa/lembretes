import type { TagCadastrada } from '../contracts/cadastroTags';
import { avisarOutrasAbas } from '../services/lacosService';
import { recarregarCadastroTags } from './useCadastroTags';

/** Fica fora do useCadastroTags para não pesar no boot: só a página de tags grava no cadastro. */
const carregarServico = () => import('../services/cadastroTagsService');

async function depoisDeMudar(): Promise<void> {
  await recarregarCadastroTags();
  avisarOutrasAbas();
}

/** Ações do cadastro: cada uma grava pelo serviço, relê e avisa as outras abas. */
export const acoesCadastroTags = {
  async salvar(nome: string, icone: string | null): Promise<TagCadastrada> {
    const { salvarTagCadastro } = await carregarServico();
    const salva = await salvarTagCadastro(nome, icone);
    await depoisDeMudar();
    return salva;
  },
  async renomear(de: string, para: string): Promise<void> {
    const { renomearTagCadastro } = await carregarServico();
    await renomearTagCadastro(de, para);
    await depoisDeMudar();
  },
  async apagar(nome: string): Promise<void> {
    const { apagarTagCadastro } = await carregarServico();
    await apagarTagCadastro(nome);
    await depoisDeMudar();
  },
};

