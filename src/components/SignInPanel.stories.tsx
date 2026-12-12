import type { Meta, StoryObj } from '@storybook/react-vite';
import { createDemoFaucet } from '../api/faucet';
import { SignInPanel } from './SignInPanel';

const meta = {
  title: 'Faucet/SignInPanel',
  component: SignInPanel,
  args: {
    client: createDemoFaucet(),
    providers: ['github', 'x', 'ens'],
    signedIn: null,
    onChange: () => {},
    onError: () => {},
  },
} satisfies Meta<typeof SignInPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllProviders: Story = {};

/** X stays hidden until its keys are set on the worker. */
export const WithoutX: Story = { args: { providers: ['github', 'ens'] } };

export const SignedInWithGitHub: Story = { args: { signedIn: 'github' } };
