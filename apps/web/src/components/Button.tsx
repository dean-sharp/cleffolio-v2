import type { ComponentPropsWithRef } from 'react';
import { Icon, type IconName } from './Icon.tsx';

type ButtonProps = Omit<ComponentPropsWithRef<'button'>, 'className'> & {
  variant?: 'primary' | 'secondary' | 'delete';
};

export function Button({ variant = 'secondary', type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`button button-${variant}`} />;
}

type IconButtonProps = Omit<
  ComponentPropsWithRef<'button'>,
  'className' | 'children' | 'aria-label'
> & {
  icon: IconName;
  /** Read out, because nothing on screen names the button. */
  label: string;
};

export function IconButton({ icon, label, type = 'button', ...props }: IconButtonProps) {
  return (
    <button {...props} type={type} className="button button-icon" aria-label={label}>
      <Icon name={icon} />
    </button>
  );
}
