'use client'

import { InputHTMLAttributes, forwardRef, useState, useEffect, ChangeEvent, useRef, useImperativeHandle, useCallback } from 'react'
import { cn, applyMask, unmaskValue, type MaskType } from '@/lib/utils'

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label?: string
  error?: string
  hint?: string
  mask?: MaskType
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void
}

// Setter nativo de `value`: escreve no campo escondido sem passar pelo setter instalado abaixo
const nativeValue = typeof window !== 'undefined'
  ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
  : undefined

/** Texto exibido a partir do valor real ("1234.56" → "R$ 1.234,56" na máscara de moeda). */
function displayFromRaw(raw: unknown, mask: MaskType): string {
  if (raw === undefined || raw === null || raw === '') return ''
  if (mask === 'currency') {
    const num = typeof raw === 'number' ? raw : parseFloat(String(raw))
    return Number.isFinite(num) ? applyMask(Math.round(num * 100).toString(), mask) : ''
  }
  return applyMask(String(raw), mask)
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, id, mask, value, defaultValue, onChange, onBlur, name, ...props }, ref) => {
    const inputRef = useRef<HTMLInputElement>(null)
    const hiddenRef = useRef<HTMLInputElement | null>(null)

    // Calcular valor inicial com máscara
    const getInitialDisplayValue = () => {
      const initialValue = value ?? defaultValue ?? ''
      return mask ? displayFromRaw(initialValue, mask) : String(initialValue)
    }

    const [displayValue, setDisplayValue] = useState<string>(getInitialDisplayValue)

    // Com register() do react-hook-form, o valor padrão, o reset() e o setValue() escrevem direto em
    // hidden.value, sem evento. O setter abaixo repassa essas escritas para o texto exibido.
    const setHiddenRef = useCallback(
      (el: HTMLInputElement | null) => {
        hiddenRef.current = el
        if (!el || !mask || !nativeValue?.get || !nativeValue.set) return
        const { get, set } = nativeValue
        Object.defineProperty(el, 'value', {
          configurable: true,
          get() {
            return get.call(this)
          },
          set(v: unknown) {
            set.call(this, v === undefined || v === null ? '' : String(v))
            setDisplayValue(displayFromRaw(v, mask))
          },
        })
      },
      [mask]
    )

    // Para máscaras, expor o hidden input (com valor real) para o react-hook-form
    // Para inputs normais, expor o input normal
    useImperativeHandle(ref, () => {
      if (mask && hiddenRef.current) {
        return hiddenRef.current
      }
      return inputRef.current as HTMLInputElement
    })

    // Sync display value when external value changes
    useEffect(() => {
      if (value !== undefined) {
        setDisplayValue(mask ? displayFromRaw(value, mask) : String(value))
      }
    }, [value, mask])

    const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
      const inputValue = e.target.value

      if (mask) {
        const maskedValue = applyMask(inputValue, mask)
        setDisplayValue(maskedValue)

        // Get the raw unmasked value to send to the form
        const rawValue = unmaskValue(maskedValue, mask)

        // Update hidden input value (setter nativo: o texto exibido já está certo)
        if (hiddenRef.current) {
          nativeValue?.set?.call(hiddenRef.current, rawValue)
        }

        // Create a new event object with the unmasked value
        // This ensures react-hook-form receives the clean value
        const nativeEvent = e.nativeEvent as InputEvent
        const newEvent = new Event('change', { bubbles: true }) as unknown as ChangeEvent<HTMLInputElement>

        Object.defineProperty(newEvent, 'target', {
          writable: true,
          value: {
            ...e.target,
            value: rawValue,
            name: name || e.target.name,
            // Com `type`, o react-hook-form lê o campo escondido e aplica valueAsNumber/setValueAs
            type: 'hidden',
          },
        })

        Object.defineProperty(newEvent, 'currentTarget', {
          writable: true,
          value: {
            ...e.currentTarget,
            value: rawValue,
            name: name || e.target.name,
          },
        })

        Object.defineProperty(newEvent, 'nativeEvent', {
          writable: true,
          value: nativeEvent,
        })

        onChange?.(newEvent)
      } else {
        setDisplayValue(inputValue)
        onChange?.(e)
      }
    }

    // Calcular valor raw atual para o hidden input
    const rawValue = mask ? unmaskValue(displayValue, mask) : ''

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={id}
            className="block text-sm font-medium text-gray-700 mb-1.5"
          >
            {label}
          </label>
        )}
        {/* Hidden input para armazenar o valor real (sem máscara) */}
        {mask && (
          <input
            ref={setHiddenRef}
            type="hidden"
            name={name}
            defaultValue={rawValue}
          />
        )}
        <input
          ref={inputRef}
          id={id}
          name={mask ? undefined : name}
          value={mask ? displayValue : value}
          defaultValue={!mask ? defaultValue : undefined}
          onChange={handleChange}
          onBlur={onBlur}
          className={cn(
            'w-full h-10 px-3 border rounded-lg text-sm transition-colors duration-200',
            'text-gray-900 bg-white',
            'focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent',
            'disabled:bg-gray-50 disabled:text-gray-500 disabled:cursor-not-allowed',
            'placeholder:text-gray-400',
            error ? 'border-red-500 focus:ring-red-500' : 'border-gray-300',
            className
          )}
          {...props}
        />
        {hint && !error && (
          <p className="mt-1.5 text-xs text-gray-500">{hint}</p>
        )}
        {error && (
          <p className="mt-1.5 text-xs text-red-600">{error}</p>
        )}
      </div>
    )
  }
)

Input.displayName = 'Input'

export default Input
