import { Directive, ElementRef, AfterViewInit, HostListener, inject, input, effect } from '@angular/core';

@Directive({
  selector: 'textarea[appAutoResize]',
  standalone: true,
})
export class AutoResizeDirective implements AfterViewInit {
  private readonly el = inject(ElementRef<HTMLTextAreaElement>);
  public readonly appAutoResize = input<unknown>();

  constructor() {
    effect(() => {
      this.appAutoResize();
      setTimeout(() => this.resize(), 0);
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.resize(), 0);
  }

  @HostListener('input')
  public onInput(): void {
    this.resize();
  }

  private resize(): void {
    const textarea = this.el.nativeElement;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }
}
