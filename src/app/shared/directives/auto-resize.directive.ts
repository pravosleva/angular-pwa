import { Directive, ElementRef, AfterViewInit, HostListener, inject } from '@angular/core';

@Directive({
  selector: 'textarea[appAutoResize]',
  standalone: true,
})
export class AutoResizeDirective implements AfterViewInit {
  private readonly el = inject(ElementRef<HTMLTextAreaElement>);

  ngAfterViewInit(): void {
    // Микрозадержка нужна, чтобы [(ngModel)] успел подставить значение при открытии модалки
    setTimeout(() => this.resize(), 0);
  }

  @HostListener('input')
  public onInput(): void {
    this.resize();
  }

  private resize(): void {
    const textarea = this.el.nativeElement;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 260)}px`;
  }
}
